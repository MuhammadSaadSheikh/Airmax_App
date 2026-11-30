import {
  initPaymentSheet,
  initStripe,
  PaymentSheetError,
  presentPaymentSheet,
} from '@stripe/stripe-react-native';
import type { CheckoutSessionDto } from '@/services/api/payment/payment.models';
import {
  PaymentCancelledError,
  PaymentSheetFailedError,
} from './checkoutErrors';

let initializedKey: string | null = null;

/** Collects card details in Stripe's native sheet; card data never reaches AIRMAX. */
export async function presentStripeCheckout(
  session: CheckoutSessionDto,
): Promise<void> {
  if (initializedKey !== session.publishableKey) {
    await initStripe({ publishableKey: session.publishableKey });
    initializedKey = session.publishableKey;
  }
  const setup = await initPaymentSheet({
    paymentIntentClientSecret: session.clientSecret,
    merchantDisplayName: session.merchantDisplayName,
  });
  if (setup.error) {
    throw new PaymentSheetFailedError(
      'Secure payment could not be prepared. Please try again.',
    );
  }
  const result = await presentPaymentSheet();
  if (result.error) {
    if (result.error.code === PaymentSheetError.Canceled) {
      throw new PaymentCancelledError();
    }
    throw new PaymentSheetFailedError(
      result.error.localizedMessage ??
        result.error.message ??
        'Payment failed. Please try again.',
    );
  }
}
