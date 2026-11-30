import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  InvoiceStatus,
  PaymentAttemptStatus,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { ExternalConfig } from './external.config';
import { PAYMENT_PROVIDER, type PaymentProvider } from './providers';

/** Payment method recorded for customer-initiated provider checkouts. */
export const CHECKOUT_PAYMENT_METHOD = 'STRIPE_CARD';

export type CheckoutConfig =
  | { enabled: false }
  | {
      enabled: true;
      provider: 'stripe';
      publishableKey: string;
      currency: string;
      merchantDisplayName: string;
    };

@Injectable()
export class ExternalPaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ExternalConfig,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  checkoutConfig(): CheckoutConfig {
    const publishableKey = this.config.get('PAYMENT_PUBLISHABLE_KEY');
    if (!this.config.enabled('PAYMENT_PROVIDER') || !publishableKey)
      return { enabled: false };
    return {
      enabled: true,
      provider: 'stripe',
      publishableKey,
      currency: this.config.get('PAYMENT_CURRENCY'),
      merchantDisplayName: this.config.get('PAYMENT_MERCHANT_NAME') || 'AIRMAX',
    };
  }

  /**
   * Starts (or resumes) the customer's own checkout for an invoice. Reusing the
   * pending checkout payment lets a customer retry after closing the sheet.
   */
  async createCustomerCheckout(invoiceId: string, actor: AuthUser) {
    const config = this.checkoutConfig();
    if (!config.enabled)
      throw new ServiceUnavailableException('Online payment is not configured');
    const paymentId = await this.prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<
        Array<{
          amount: Prisma.Decimal;
          customerId: string;
          status: InvoiceStatus;
        }>
      >`SELECT "amount", "customerId", "status" FROM "Invoice" WHERE "id" = ${invoiceId}::uuid FOR UPDATE`;
      const invoice = locked[0];
      if (!invoice) throw new NotFoundException('Invoice not found');
      const customer = await tx.customer.findUnique({
        where: { id: invoice.customerId },
        select: { userId: true },
      });
      if (!customer || customer.userId !== actor.sub)
        throw new ForbiddenException('Invoice access denied');
      if (
        invoice.status !== InvoiceStatus.PENDING &&
        invoice.status !== InvoiceStatus.OVERDUE
      )
        throw new ConflictException(
          `Invoice in ${invoice.status} status cannot receive payment`,
        );
      const pending = await tx.payment.findFirst({
        where: { invoiceId, status: PaymentStatus.PENDING },
        select: { id: true, method: true },
      });
      if (pending) {
        if (pending.method !== CHECKOUT_PAYMENT_METHOD)
          throw new ConflictException(
            'Invoice already has an active payment attempt',
          );
        return pending.id;
      }
      const created = await tx.payment.create({
        data: {
          invoice: { connect: { id: invoiceId } },
          customer: { connect: { id: invoice.customerId } },
          amount: invoice.amount,
          method: CHECKOUT_PAYMENT_METHOD,
          status: PaymentStatus.PENDING,
          idempotencyKey: `airmax:checkout:${randomUUID()}`,
          attempts: {
            create: {
              status: PaymentAttemptStatus.PENDING,
              metadata: { event: 'CUSTOMER_CHECKOUT_STARTED' },
            },
          },
        },
        select: { id: true },
      });
      return created.id;
    });
    const intent = await this.createPayment(paymentId);
    if (!intent.clientSecret)
      throw new ServiceUnavailableException(
        'External service temporarily unavailable',
      );
    return {
      paymentId,
      invoiceId,
      clientSecret: intent.clientSecret,
      publishableKey: config.publishableKey,
      currency: config.currency,
      merchantDisplayName: config.merchantDisplayName,
    };
  }
  /**
   * Called before the office records a payment for an invoice. An open card
   * checkout is cancelled at Stripe first, so the customer cannot pay the
   * same invoice twice. A card payment that is processing or has succeeded
   * is never cancelled: the office payment is refused instead, and the
   * webhook settles the invoice.
   */
  async releaseCheckout(invoiceId: string) {
    const checkout = await this.prisma.payment.findFirst({
      where: {
        invoiceId,
        status: PaymentStatus.PENDING,
        method: CHECKOUT_PAYMENT_METHOD,
      },
      select: { id: true, externalReference: true },
    });
    if (!checkout) return;
    if (checkout.externalReference) {
      const { state } = await this.provider.cancelPayment(
        checkout.externalReference,
      );
      if (state === 'SUCCESS')
        throw new ConflictException(
          'This invoice was just paid by card. Wait for the card payment to be confirmed instead of recording another payment.',
        );
      if (state !== 'FAILED')
        throw new ConflictException(
          'The customer is completing a card payment for this invoice. Try again in a few minutes.',
        );
    }
    await this.prisma.$transaction(async tx => {
      const changed = await tx.payment.updateMany({
        where: { id: checkout.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.FAILED, processedAt: new Date() },
      });
      if (changed.count !== 1) return;
      await tx.paymentAttempt.create({
        data: {
          paymentId: checkout.id,
          status: PaymentAttemptStatus.FAILED,
          provider: 'stripe',
          providerReference: checkout.externalReference,
          failureReason: 'Cancelled because the office recorded a payment',
          metadata: { event: 'CHECKOUT_SUPERSEDED' },
        },
      });
    });
  }

  async createPayment(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { invoice: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (
      payment.status !== 'PENDING' ||
      !['PENDING', 'OVERDUE'].includes(payment.invoice.status)
    )
      throw new ConflictException('Payment is not payable');
    const amount = payment.amount.mul(100).toNumber();
    const result = payment.externalReference
      ? await this.provider.verifyPayment(payment.externalReference)
      : await this.provider.createPayment({
          paymentId,
          amount,
          currency: this.config.get('PAYMENT_CURRENCY'),
          idempotencyKey: `airmax:payment:${paymentId}`,
        });
    if (
      result.paymentId !== paymentId ||
      result.amount !== amount ||
      result.currency !== this.config.get('PAYMENT_CURRENCY')
    )
      throw new BadRequestException('Provider payment mismatch');
    await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId}::uuid FOR UPDATE`;
      const current = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
      });
      if (current.status !== 'PENDING')
        throw new ConflictException('Payment changed during provider creation');
      if (
        current.externalReference &&
        current.externalReference !== result.reference
      )
        throw new ConflictException('Payment provider reference conflict');
      const prior = await tx.paymentAttempt.findFirst({
        where: {
          paymentId,
          provider: 'stripe',
          providerReference: result.reference,
        },
      });
      if (!prior)
        await tx.paymentAttempt.create({
          data: {
            paymentId,
            provider: 'stripe',
            providerReference: result.reference,
            status: 'PENDING',
            metadata: { event: 'PROVIDER_PAYMENT_CREATED' },
          },
        });
      await tx.payment.update({
        where: { id: paymentId },
        data: { externalReference: result.reference },
      });
    });
    return {
      paymentId,
      providerReference: result.reference,
      clientSecret: result.clientSecret,
    };
  }
  async refundPayment(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { attempts: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status === 'REFUNDED') return { paymentId, status: 'REFUNDED' };
    if (
      payment.status !== 'SUCCESS' ||
      !payment.externalReference ||
      !payment.attempts.some(
        a =>
          a.provider === 'stripe' &&
          a.providerReference === payment.externalReference,
      )
    )
      throw new ConflictException(
        'Payment cannot be refunded through this provider',
      );
    await this.provider.refundPayment(
      payment.externalReference,
      `airmax:refund:${paymentId}`,
    );
    return {
      paymentId,
      status: 'PENDING',
      message: 'Refund requested; awaiting verified webhook',
    };
  }
}
