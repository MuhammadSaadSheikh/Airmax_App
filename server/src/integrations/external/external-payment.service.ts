import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ExternalConfig } from './external.config';
import { PAYMENT_PROVIDER, type PaymentProvider } from './providers';
@Injectable()
export class ExternalPaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ExternalConfig,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}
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
