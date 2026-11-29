export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');
export const SMS_PROVIDER = Symbol('SMS_PROVIDER');
export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');
export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');
export type PaymentState = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';
export interface ProviderPayment {
  reference: string;
  paymentId: string;
  amount: number;
  currency: string;
  state: PaymentState;
  clientSecret?: string;
}
export interface PaymentEvent {
  id: string;
  type: string;
  payment: ProviderPayment;
}
export interface PaymentProvider {
  createPayment(input: {
    paymentId: string;
    amount: number;
    currency: string;
    idempotencyKey: string;
  }): Promise<ProviderPayment>;
  verifyPayment(reference: string): Promise<ProviderPayment>;
  /** Cancels an open payment; resolves with its state afterwards. */
  cancelPayment(reference: string): Promise<ProviderPayment>;
  refundPayment(reference: string, idempotencyKey: string): Promise<void>;
  handleWebhook(body: Buffer, signature: string): PaymentEvent | null;
}
export interface EmailProvider {
  send(to: string, subject: string, text: string, key?: string): Promise<void>;
}
export interface SmsProvider {
  send(to: string, text: string): Promise<void>;
}
export interface PushProvider {
  send(
    userId: string,
    title: string,
    message: string,
    eventId: string,
    /** String key/values the app reads when the notification is opened. */
    data?: Record<string, string>,
  ): Promise<void>;
}
export interface StorageProvider {
  upload(key: string, body: Buffer, contentType: string): Promise<void>;
  downloadUrl(key: string): Promise<string>;
  delete(key: string): Promise<void>;
}
