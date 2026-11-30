import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { reopenInvoiceAfterRefund } from '../../invoices/invoice-refund';
import {
  DUPLICATE_PAYMENT_EVENT,
  DUPLICATE_PAYMENT_REASON,
} from './duplicate-payment';
import { NotificationsService } from '../../notifications/notifications.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ExternalConfig } from './external.config';
import { SubscriptionNetworkSync } from '../mikrotik/subscription-network-sync.service';
import {
  PAYMENT_PROVIDER,
  type PaymentProvider,
  type PaymentEvent,
} from './providers';
@Injectable()
export class WebhookService {
  private readonly logger = new Logger('Webhook');
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ExternalConfig,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly notifications: NotificationsService,
    private readonly networkSync: SubscriptionNetworkSync,
  ) {}
  async process(body: Buffer, signature: string) {
    if (
      !Buffer.isBuffer(body) ||
      body.length > 1048576 ||
      !signature ||
      signature.length > 4096
    )
      throw new BadRequestException('Invalid webhook request');
    const event = this.provider.handleWebhook(body, signature);
    if (!event) return { received: true, ignored: true };
    if (
      !/^evt_[a-zA-Z0-9]+$/.test(event.id) ||
      !/^pi_[a-zA-Z0-9]+$/.test(event.payment.reference)
    )
      throw new BadRequestException('Invalid webhook event');
    // Retrieve authoritative state, rather than trusting the client or a stale success event.
    const verified = await this.provider.verifyPayment(event.payment.reference);
    if (
      verified.reference !== event.payment.reference ||
      verified.amount !== event.payment.amount ||
      verified.currency !== event.payment.currency
    )
      throw new BadRequestException('Webhook verification mismatch');
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        verified.paymentId || '',
      )
    )
      throw new BadRequestException('Invalid provider payment identity');
    const state =
      event.payment.state === 'REFUNDED' ? 'REFUNDED' : verified.state;
    const normalized: PaymentEvent = {
      ...event,
      payment: { ...verified, state },
    };
    const applied = await this.apply(normalized);
    const result = applied.outcome;
    if (result === 'applied' && applied.customerId)
      await this.notifyCustomer(applied.customerId, state);
    if (result === 'applied' && state === 'SUCCESS')
      await this.networkSync.syncPayment(verified.paymentId);
    if (result === 'duplicate_payment' && applied.customerId)
      await this.notifications.notifyCustomerSafely(applied.customerId, {
        kind: 'billing',
        title: 'Extra payment received',
        message:
          'Your invoice was already paid, so this card payment will be refunded.',
      });
    this.logger.log(
      JSON.stringify({
        event: 'webhook.processed',
        provider: 'stripe',
        eventId: event.id,
        outcome: result,
      }),
    );
    return { received: true, outcome: result };
  }
  private async apply(event: PaymentEvent) {
    return this.prisma.$transaction(async tx => {
      // Transaction-scoped lock serializes duplicate events across all API replicas.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${event.id}))`;
      if (await tx.externalWebhookEvent.findUnique({ where: { id: event.id } }))
        return { outcome: 'duplicate', customerId: null };
      const ref = await tx.payment.findUnique({
        where: { id: event.payment.paymentId },
      });
      if (!ref) throw new BadRequestException('Unknown provider payment');
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${ref.invoiceId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${ref.id}::uuid FOR UPDATE`;
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: ref.id },
        include: { invoice: true, attempts: true },
      });
      if (
        payment.externalReference !== event.payment.reference ||
        !payment.attempts.some(
          a =>
            a.provider === 'stripe' &&
            a.providerReference === event.payment.reference,
        )
      )
        throw new ConflictException('Provider payment is not linked yet');
      if (
        payment.amount.mul(100).toNumber() !== event.payment.amount ||
        event.payment.currency !== this.config.get('PAYMENT_CURRENCY')
      )
        throw new BadRequestException('Payment amount or currency mismatch');
      let outcome = 'ignored';
      const next = event.payment.state;
      if (
        payment.status === 'PENDING' &&
        next === 'SUCCESS' &&
        !['PENDING', 'OVERDUE'].includes(payment.invoice.status)
      ) {
        // The card was charged after the invoice was settled another way.
        // Keep the money on record, leave the invoice alone and flag it for
        // a refund; rejecting the event would only make Stripe retry it.
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'SUCCESS', processedAt: new Date() },
        });
        await tx.paymentAttempt.create({
          data: {
            paymentId: payment.id,
            provider: 'stripe',
            providerReference: event.payment.reference,
            status: 'SUCCESS',
            failureReason: DUPLICATE_PAYMENT_REASON,
            metadata: { event: DUPLICATE_PAYMENT_EVENT, eventId: event.id },
          },
        });
        outcome = 'duplicate_payment';
      } else if (payment.status === 'PENDING' && next === 'SUCCESS') {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'SUCCESS', processedAt: new Date() },
        });
        await tx.paymentAttempt.create({
          data: {
            paymentId: payment.id,
            provider: 'stripe',
            providerReference: event.payment.reference,
            status: 'SUCCESS',
            metadata: { eventId: event.id },
          },
        });
        await tx.invoice.update({
          where: { id: payment.invoiceId },
          data: {
            status: 'PAID',
            paidAt: new Date(),
            events: {
              create: {
                type: 'MARKED_PAID',
                previousStatus: payment.invoice.status,
                currentStatus: 'PAID',
                metadata: {
                  event: 'PROVIDER_PAYMENT_APPLIED',
                  paymentId: payment.id,
                },
              },
            },
          },
        });
        await tx.$queryRaw`SELECT "id" FROM "Subscription" WHERE "id" = ${payment.invoice.subscriptionId}::uuid FOR UPDATE`;
        const subscription = await tx.subscription.findUniqueOrThrow({
          where: { id: payment.invoice.subscriptionId },
        });
        if (subscription.customerId !== payment.customerId)
          throw new ConflictException('Subscription ownership mismatch');
        // Do not undo cancellation, suspension, or expired service periods.
        if (
          subscription.status === 'PENDING' &&
          subscription.startsAt <= new Date() &&
          (!subscription.endsAt || subscription.endsAt > new Date())
        ) {
          await tx.subscription.update({
            where: { id: subscription.id },
            data: {
              status: 'ACTIVE',
              history: {
                create: {
                  type: 'STATUS_CHANGED',
                  previousStatus: 'PENDING',
                  currentStatus: 'ACTIVE',
                  metadata: {
                    event: 'PROVIDER_PAYMENT_ACTIVATED',
                    paymentId: payment.id,
                  },
                },
              },
            },
          });
        }
        outcome = 'applied';
      } else if (payment.status === 'PENDING' && next === 'FAILED') {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'FAILED', processedAt: new Date() },
        });
        await tx.paymentAttempt.create({
          data: {
            paymentId: payment.id,
            provider: 'stripe',
            providerReference: event.payment.reference,
            status: 'FAILED',
            failureReason: 'Provider payment cancelled',
          },
        });
        outcome = 'applied';
      } else if (payment.status === 'SUCCESS' && next === 'REFUNDED') {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'REFUNDED', refundedAt: new Date() },
        });
        await tx.paymentAttempt.create({
          data: {
            paymentId: payment.id,
            provider: 'stripe',
            providerReference: event.payment.reference,
            status: 'SUCCESS',
            metadata: { event: 'PROVIDER_REFUND_COMPLETED', eventId: event.id },
          },
        });
        await reopenInvoiceAfterRefund(tx, {
          invoiceId: payment.invoiceId,
          paymentId: payment.id,
        });
        outcome = 'applied';
      } else if (payment.status === 'PENDING' && next === 'REFUNDED') {
        // Retry after success is reconciled; never acknowledge and lose an early refund.
        throw new ConflictException('Refund arrived before payment settlement');
      }
      await tx.externalWebhookEvent.create({
        data: {
          id: event.id,
          provider: 'stripe',
          type: event.type,
          paymentId: payment.id,
          outcome,
        },
      });
      return { outcome, customerId: payment.customerId };
    });
  }

  // Runs after the payment transaction commits; never fails the webhook.
  private async notifyCustomer(customerId: string, state: string) {
    const notice =
      state === 'SUCCESS'
        ? {
            title: 'Payment received',
            message: 'Your payment was confirmed and your invoice is paid.',
          }
        : state === 'REFUNDED'
          ? {
              title: 'Refund completed',
              message: 'Your payment was refunded to the original method.',
            }
          : {
              title: 'Payment not completed',
              message: 'Your payment was cancelled. You can try again.',
            };
    await this.notifications.notifyCustomerSafely(customerId, {
      kind: 'billing',
      ...notice,
    });
  }
}
