import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Prisma, SubscriptionStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { MikroTikError } from './mikrotik.error';
import { NetworkService } from './network.service';

export type RouterSyncOutcome =
  'synced' | 'in_sync' | 'no_account' | 'not_configured' | 'failed';

const LOCK_KEY = 'router:sync:lock';
const LOCK_TTL_MS = 5 * 60_000;
const RELEASE_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`;
const PAGE = 100;

/**
 * Keeps each subscription's PPPoE account on the router in step with its
 * status (ACTIVE means enabled, anything else disabled) and its package's
 * PPP profile, which sets the speed. The database is the
 * source of truth; `routerEnabled` records what the router last confirmed,
 * and `routerProfile` likewise, so a change the router missed (offline, timeout) is retried by the
 * periodic reconcile instead of being lost.
 */
@Injectable()
export class SubscriptionNetworkSync
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('RouterSync');
  private readonly intervalMinutes: number;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly network: NetworkService,
    private readonly redis: RedisService,
    config: ConfigService,
  ) {
    const value = config.get<string>('ROUTER_SYNC_INTERVAL_MINUTES') ?? '5';
    const minutes = Number(value);
    if (!/^\d+$/.test(String(value).trim()) || minutes > 1440)
      throw new Error('ROUTER_SYNC_INTERVAL_MINUTES must be 0 to 1440');
    this.intervalMinutes = minutes;
  }

  onApplicationBootstrap() {
    if (!this.intervalMinutes) return;
    this.timer = setInterval(() => {
      this.reconcile().catch(() =>
        this.logger.warn(JSON.stringify({ event: 'router.reconcile_failed' })),
      );
    }, this.intervalMinutes * 60_000);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Never throws: the status change has already committed. */
  async sync(subscriptionId: string): Promise<RouterSyncOutcome> {
    try {
      const subscription = await this.prisma.subscription.findUnique({
        where: { id: subscriptionId },
        select: {
          status: true,
          packageId: true,
          pppoeUsername: true,
          routerEnabled: true,
          routerProfile: true,
          package: { select: { routerProfile: true } },
        },
      });
      if (!subscription?.pppoeUsername) return 'no_account';
      const username = subscription.pppoeUsername;
      const profile = subscription.package?.routerProfile ?? null;
      const enabled = subscription.status === SubscriptionStatus.ACTIVE;
      const needsProfile = !!profile && subscription.routerProfile !== profile;
      const needsAccess = subscription.routerEnabled !== enabled;
      if (!needsProfile && !needsAccess) return 'in_sync';
      try {
        // Speed first, so a restored customer never reconnects on the old one.
        if (needsProfile) {
          await this.network.setUserProfile(
            username,
            profile,
            'subscription-sync',
          );
          await this.prisma.subscription.updateMany({
            where: {
              id: subscriptionId,
              packageId: subscription.packageId,
              pppoeUsername: username,
            },
            data: { routerProfile: profile },
          });
        }
        if (needsAccess) {
          await this.network.setUserAccess(
            username,
            enabled,
            'subscription-sync',
          );
          // Only record it if nothing changed meanwhile; otherwise that
          // change runs its own sync (or the reconcile picks it up).
          await this.prisma.subscription.updateMany({
            where: {
              id: subscriptionId,
              status: subscription.status,
              pppoeUsername: username,
            },
            data: { routerEnabled: enabled },
          });
        }
      } catch (error) {
        if (error instanceof MikroTikError && error.code === 'NOT_CONFIGURED')
          return 'not_configured';
        return 'failed';
      }
      return 'synced';
    } catch {
      this.logger.warn(JSON.stringify({ event: 'router.sync_failed' }));
      return 'failed';
    }
  }

  /** After a payment: the invoice's subscription may have just started. */
  async syncInvoice(invoiceId: string): Promise<RouterSyncOutcome> {
    const invoice = await this.prisma.invoice
      .findUnique({
        where: { id: invoiceId },
        select: { subscriptionId: true },
      })
      .catch(() => null);
    return invoice ? this.sync(invoice.subscriptionId) : 'no_account';
  }

  /** After a card payment webhook, which knows the payment, not the invoice. */
  async syncPayment(paymentId: string): Promise<RouterSyncOutcome> {
    const payment = await this.prisma.payment
      .findUnique({ where: { id: paymentId }, select: { invoiceId: true } })
      .catch(() => null);
    return payment ? this.syncInvoice(payment.invoiceId) : 'no_account';
  }

  /**
   * Retries every subscription whose router state differs from (or was never
   * confirmed for) its status. One replica at a time; stops early when no
   * router is configured.
   */
  async reconcile(): Promise<{
    checked: number;
    synced: number;
    failed: number;
  }> {
    const result = { checked: 0, synced: 0, failed: 0 };
    const token = randomUUID();
    if (
      (await this.redis.set(LOCK_KEY, token, 'PX', LOCK_TTL_MS, 'NX')) !== 'OK'
    )
      return result;
    try {
      const active = SubscriptionStatus.ACTIVE;
      const drifted: Prisma.SubscriptionWhereInput = {
        pppoeUsername: { not: null },
        OR: [
          { status: active, routerEnabled: { not: true } },
          { status: active, routerEnabled: null },
          { status: { not: active }, routerEnabled: { not: false } },
          { status: { not: active }, routerEnabled: null },
        ],
      };
      const access = await this.prisma.subscription.findMany({
        where: drifted,
        select: { id: true },
        orderBy: { updatedAt: 'asc' },
        take: PAGE,
      });
      // A package's profile can change for all its subscribers at once.
      const speed = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT s."id" FROM "Subscription" s
        JOIN "Package" p ON p."id" = s."packageId"
        WHERE s."pppoeUsername" IS NOT NULL
          AND s."status" IN ('PENDING', 'ACTIVE', 'SUSPENDED')
          AND p."routerProfile" IS NOT NULL
          AND s."routerProfile" IS DISTINCT FROM p."routerProfile"
        ORDER BY s."updatedAt" ASC
        LIMIT ${PAGE}`;
      const pending = [
        ...new Set([...access, ...speed].map(row => row.id)),
      ].map(id => ({ id }));
      for (const { id } of pending) {
        result.checked += 1;
        const outcome = await this.sync(id);
        if (outcome === 'not_configured') break;
        if (outcome === 'synced') result.synced += 1;
        if (outcome === 'failed') result.failed += 1;
      }
      if (result.checked)
        this.logger.log(
          JSON.stringify({ event: 'router.reconcile', ...result }),
        );
      return result;
    } finally {
      await this.redis.eval(RELEASE_LOCK, 1, LOCK_KEY, token).catch(() => 0);
    }
  }
}
