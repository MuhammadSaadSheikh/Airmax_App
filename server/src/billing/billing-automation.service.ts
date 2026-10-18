import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BillingPeriod,
  InvoiceEventType,
  InvoiceStatus,
  Prisma,
  SubscriptionHistoryType,
  SubscriptionStatus,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { MikroTikError } from '../integrations/mikrotik/mikrotik.error';
import { NetworkService } from '../integrations/mikrotik/network.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import {
  type BillingAutomationConfig,
  loadBillingAutomationConfig,
} from './billing-automation.config';

const DAY_MS = 86_400_000;
const PAGE = 200;
const LOCK_KEY = 'billing:automation:lock';
const LOCK_TTL_MS = 10 * 60_000;
const RELEASE_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`;
export const AUTOMATION_SUSPENDED = 'AUTOMATION_SUSPENDED';

const PERIOD_MONTHS: Record<BillingPeriod, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMI_ANNUAL: 6,
  ANNUAL: 12,
};

/** Adds whole months in UTC, clamping to the last day (Jan 31 + 1 → Feb 28). */
export function addBillingPeriod(start: Date, period: BillingPeriod): Date {
  const months = PERIOD_MONTHS[period];
  const target = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1),
  );
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  target.setUTCHours(
    start.getUTCHours(),
    start.getUTCMinutes(),
    start.getUTCSeconds(),
    start.getUTCMilliseconds(),
  );
  return target;
}

/** Deterministic per subscription period, so a repeated run cannot double-bill. */
export function automationInvoiceNumber(
  periodStart: Date,
  subscriptionId: string,
) {
  const day = periodStart.toISOString().slice(0, 10).replace(/-/g, '');
  return `INV-${day}-${subscriptionId.slice(0, 8).toUpperCase()}`;
}

export type BillingRunSummary = {
  skipped: boolean;
  overdue: number;
  generated: number;
  suspended: number;
  restored: number;
  provisioningFailures: number;
};

/**
 * Renewal invoicing, overdue marking, and suspension/restoration for unpaid
 * service. Only one API replica runs at a time (Redis lock). Suspension only
 * happens when BILLING_SUSPENSION_ENABLED=true, and only subscriptions this
 * automation suspended are restored automatically.
 */
@Injectable()
export class BillingAutomationService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('BillingAutomation');
  private readonly settings: BillingAutomationConfig;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
    private readonly network: NetworkService,
    config: ConfigService,
  ) {
    this.settings = loadBillingAutomationConfig(config);
  }

  onApplicationBootstrap() {
    if (!this.settings.enabled) return;
    this.timer = setInterval(() => {
      this.runOnce().catch(error =>
        this.logger.error(
          JSON.stringify({
            event: 'billing.run_failed',
            error: error instanceof Error ? error.name : 'UnknownError',
          }),
        ),
      );
    }, this.settings.intervalMinutes * 60_000);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce(now = new Date()): Promise<BillingRunSummary> {
    const token = randomUUID();
    const summary: BillingRunSummary = {
      skipped: false,
      overdue: 0,
      generated: 0,
      suspended: 0,
      restored: 0,
      provisioningFailures: 0,
    };
    if (
      (await this.redis.set(LOCK_KEY, token, 'PX', LOCK_TTL_MS, 'NX')) !== 'OK'
    )
      return { ...summary, skipped: true };
    try {
      summary.overdue = await this.markOverdue(now);
      summary.generated = await this.generateInvoices(now);
      if (this.settings.suspensionEnabled)
        summary.suspended = await this.suspendOverdue(now, summary);
      summary.restored = await this.restoreSettled(now, summary);
      this.logger.log(JSON.stringify({ event: 'billing.run', ...summary }));
      return summary;
    } finally {
      await this.redis.eval(RELEASE_LOCK, 1, LOCK_KEY, token).catch(() => 0);
    }
  }

  private cutoff(now: Date) {
    return new Date(now.getTime() - this.settings.suspensionGraceDays * DAY_MS);
  }

  async markOverdue(now: Date): Promise<number> {
    let count = 0;
    const due = await this.prisma.invoice.findMany({
      where: { status: InvoiceStatus.PENDING, dueAt: { lt: now } },
      select: { id: true, number: true, customerId: true },
      orderBy: { dueAt: 'asc' },
      take: PAGE,
    });
    for (const invoice of due) {
      const changed = await this.prisma.$transaction(async tx => {
        const updated = await tx.invoice.updateMany({
          where: { id: invoice.id, status: InvoiceStatus.PENDING },
          data: { status: InvoiceStatus.OVERDUE },
        });
        if (updated.count !== 1) return false;
        await tx.invoiceEvent.create({
          data: {
            invoiceId: invoice.id,
            type: InvoiceEventType.STATUS_CHANGED,
            previousStatus: InvoiceStatus.PENDING,
            currentStatus: InvoiceStatus.OVERDUE,
            metadata: { event: 'AUTOMATION_OVERDUE' },
          },
        });
        return true;
      });
      if (!changed) continue;
      count += 1;
      await this.notifications.notifyCustomerSafely(invoice.customerId, {
        kind: 'billing',
        title: `Invoice ${invoice.number} is overdue`,
        message: 'Please pay your invoice to avoid a service interruption.',
        data: { invoiceId: invoice.id },
      });
    }
    return count;
  }

  async generateInvoices(now: Date): Promise<number> {
    let count = 0;
    let cursor: string | undefined;
    const horizon = now.getTime() + this.settings.invoiceLeadDays * DAY_MS;
    for (;;) {
      const page = await this.prisma.subscription.findMany({
        where: { status: SubscriptionStatus.ACTIVE },
        include: {
          package: true,
          customer: { include: { user: { select: { phone: true } } } },
          invoices: {
            where: { status: { not: InvoiceStatus.CANCELLED } },
            orderBy: { periodEnd: 'desc' },
            take: 1,
            select: { periodEnd: true },
          },
        },
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      for (const subscription of page) {
        const periodStart =
          subscription.invoices[0]?.periodEnd ?? subscription.startsAt;
        if (periodStart.getTime() > horizon) continue;
        if (subscription.endsAt && periodStart >= subscription.endsAt) continue;
        if (await this.issueRenewal(subscription, periodStart)) count += 1;
      }
      if (page.length < PAGE) return count;
      cursor = page[page.length - 1]?.id;
    }
  }

  private async issueRenewal(
    subscription: Prisma.SubscriptionGetPayload<{
      include: {
        package: true;
        customer: { include: { user: { select: { phone: true } } } };
      };
    }>,
    periodStart: Date,
  ): Promise<boolean> {
    const pkg = subscription.package;
    const periodEnd = addBillingPeriod(periodStart, pkg.billingPeriod);
    const dueAt = new Date(
      periodStart.getTime() + this.settings.paymentTermsDays * DAY_MS,
    );
    const number = automationInvoiceNumber(periodStart, subscription.id);
    try {
      const invoice = await this.prisma.invoice.create({
        data: {
          number,
          customerId: subscription.customerId,
          subscriptionId: subscription.id,
          customerNameSnapshot: subscription.customer.name,
          customerPhoneSnapshot: subscription.customer.user.phone,
          packageNameSnapshot: pkg.name,
          packageSpeedSnapshot: pkg.speedMbps,
          amount: pkg.price,
          billingPeriod: pkg.billingPeriod,
          periodStart,
          periodEnd,
          dueAt,
          // Renewals are issued directly so the customer can pay them.
          status: InvoiceStatus.PENDING,
          events: {
            create: {
              type: InvoiceEventType.GENERATED,
              currentStatus: InvoiceStatus.PENDING,
              metadata: {
                event: 'AUTOMATION_GENERATED',
                subscriptionId: subscription.id,
                packageSnapshot: {
                  id: pkg.id,
                  name: pkg.name,
                  speedMbps: pkg.speedMbps,
                  price: pkg.price.toString(),
                  billingPeriod: pkg.billingPeriod,
                },
              },
            },
          },
        },
      });
      await this.notifications.notifyCustomerSafely(subscription.customerId, {
        kind: 'billing',
        title: `New invoice ${invoice.number}`,
        message: `PKR ${pkg.price.toString()} is due on ${dueAt
          .toISOString()
          .slice(0, 10)}.`,
        data: { invoiceId: invoice.id },
      });
      return true;
    } catch (error) {
      // Already issued by an earlier run for this period.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        return false;
      throw error;
    }
  }

  async suspendOverdue(now: Date, summary: BillingRunSummary): Promise<number> {
    let count = 0;
    const overdue = await this.prisma.subscription.findMany({
      where: {
        status: SubscriptionStatus.ACTIVE,
        invoices: {
          some: {
            status: InvoiceStatus.OVERDUE,
            dueAt: { lt: this.cutoff(now) },
          },
        },
      },
      select: { id: true, customerId: true, pppoeUsername: true },
      take: PAGE,
    });
    for (const subscription of overdue) {
      const changed = await this.transition(
        subscription.id,
        SubscriptionStatus.ACTIVE,
        SubscriptionStatus.SUSPENDED,
        AUTOMATION_SUSPENDED,
      );
      if (!changed) continue;
      count += 1;
      await this.provision(subscription.pppoeUsername, false, summary);
      await this.notifications.notifyCustomerSafely(subscription.customerId, {
        kind: 'service',
        title: 'Service suspended',
        message:
          'Your internet service is suspended because an invoice is overdue. Pay it to restore service.',
        data: { subscriptionId: subscription.id },
      });
    }
    return count;
  }

  async restoreSettled(now: Date, summary: BillingRunSummary): Promise<number> {
    let count = 0;
    const suspended = await this.prisma.subscription.findMany({
      where: {
        status: SubscriptionStatus.SUSPENDED,
        invoices: {
          none: {
            status: InvoiceStatus.OVERDUE,
            dueAt: { lt: this.cutoff(now) },
          },
        },
      },
      select: {
        id: true,
        customerId: true,
        pppoeUsername: true,
        history: {
          orderBy: { occurredAt: 'desc' },
          take: 1,
          select: { metadata: true },
        },
      },
      take: PAGE,
    });
    for (const subscription of suspended) {
      // An administrator's manual suspension is never undone automatically.
      const last = subscription.history[0]?.metadata as
        { event?: unknown } | null | undefined;
      if (last?.event !== AUTOMATION_SUSPENDED) continue;
      const changed = await this.transition(
        subscription.id,
        SubscriptionStatus.SUSPENDED,
        SubscriptionStatus.ACTIVE,
        'AUTOMATION_RESTORED',
      );
      if (!changed) continue;
      count += 1;
      await this.provision(subscription.pppoeUsername, true, summary);
      await this.notifications.notifyCustomerSafely(subscription.customerId, {
        kind: 'service',
        title: 'Service restored',
        message:
          'Thank you for your payment. Your internet service is active again.',
        data: { subscriptionId: subscription.id },
      });
    }
    return count;
  }

  private transition(
    id: string,
    from: SubscriptionStatus,
    to: SubscriptionStatus,
    event: string,
  ) {
    return this.prisma.$transaction(async tx => {
      const updated = await tx.subscription.updateMany({
        where: { id, status: from },
        data: { status: to },
      });
      if (updated.count !== 1) return false;
      await tx.subscriptionHistory.create({
        data: {
          subscriptionId: id,
          type: SubscriptionHistoryType.STATUS_CHANGED,
          previousStatus: from,
          currentStatus: to,
          metadata: { event },
        },
      });
      return true;
    });
  }

  // The database is the billing record; a router failure is logged and counted.
  private async provision(
    username: string | null,
    enabled: boolean,
    summary: BillingRunSummary,
  ) {
    if (!username) return;
    try {
      await this.network.setUserEnabledForBilling(username, enabled);
    } catch (error) {
      if (error instanceof MikroTikError && error.code === 'NOT_CONFIGURED')
        return;
      summary.provisioningFailures += 1;
    }
  }
}
