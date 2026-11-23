import { BadRequestException, Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { ExternalConfig } from './external.config';
import type {
  PaymentProvider,
  ProviderPayment,
  PaymentEvent,
} from './providers';
import { providerCall, unavailable } from './provider-http';
@Injectable()
export class StripePaymentProvider implements PaymentProvider {
  private readonly stripe?: Stripe;
  constructor(private readonly config: ExternalConfig) {
    if (config.enabled('PAYMENT_PROVIDER'))
      this.stripe = new Stripe(config.get('PAYMENT_SECRET'), {
        timeout: 10000,
        maxNetworkRetries: 2,
        ...config.stripeApiOverride(),
      });
  }
  private client() {
    return this.stripe || unavailable();
  }
  private map(intent: Stripe.PaymentIntent): ProviderPayment {
    return {
      reference: intent.id,
      paymentId: intent.metadata.airmaxPaymentId,
      amount: intent.amount,
      currency: intent.currency,
      state:
        intent.status === 'succeeded'
          ? 'SUCCESS'
          : intent.status === 'canceled'
            ? 'FAILED'
            : 'PENDING',
      clientSecret: intent.client_secret || undefined,
    };
  }
  async createPayment(input: {
    paymentId: string;
    amount: number;
    currency: string;
    idempotencyKey: string;
  }) {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0)
      throw new BadRequestException('Invalid payment amount');
    return providerCall('stripe', async () =>
      this.map(
        await this.client().paymentIntents.create(
          {
            amount: input.amount,
            currency: input.currency,
            metadata: { airmaxPaymentId: input.paymentId },
            automatic_payment_methods: { enabled: true },
          },
          { idempotencyKey: input.idempotencyKey },
        ),
      ),
    );
  }
  async verifyPayment(reference: string) {
    return providerCall('stripe', async () =>
      this.map(await this.client().paymentIntents.retrieve(reference)),
    );
  }
  // Stripe refuses to cancel a processing or succeeded intent; the state
  // read back afterwards tells the caller which one it was.
  async cancelPayment(reference: string) {
    try {
      return this.map(await this.client().paymentIntents.cancel(reference));
    } catch {
      return this.verifyPayment(reference);
    }
  }
  async refundPayment(reference: string, idempotencyKey: string) {
    await providerCall('stripe', () =>
      this.client().refunds.create(
        { payment_intent: reference },
        { idempotencyKey },
      ),
    );
  }
  handleWebhook(body: Buffer, signature: string): PaymentEvent | null {
    const client = this.client();
    let event: Stripe.Event;
    try {
      event = client.webhooks.constructEvent(
        body,
        signature,
        this.config.get('PAYMENT_WEBHOOK_SECRET'),
        300,
      );
    } catch {
      throw new BadRequestException('Invalid webhook signature or payload');
    }
    if (!event.id || !event.data?.object)
      throw new BadRequestException('Invalid webhook event');
    if (
      event.type === 'payment_intent.succeeded' ||
      event.type === 'payment_intent.canceled'
    ) {
      return {
        id: event.id,
        type: event.type,
        payment: this.map(event.data.object),
      };
    }
    // A failed attempt is retriable on the same intent; it must not terminally fail AIRMAX payment.
    if (event.type === 'payment_intent.payment_failed')
      return {
        id: event.id,
        type: event.type,
        payment: this.map(event.data.object),
      };
    if (event.type === 'charge.refunded') {
      const charge = event.data.object;
      if (
        !charge.refunded ||
        charge.amount_refunded !== charge.amount ||
        typeof charge.payment_intent !== 'string'
      )
        return null;
      return {
        id: event.id,
        type: event.type,
        payment: {
          reference: charge.payment_intent,
          paymentId: charge.metadata.airmaxPaymentId,
          amount: charge.amount,
          currency: charge.currency,
          state: 'REFUNDED',
        },
      };
    }
    return null;
  }
}
