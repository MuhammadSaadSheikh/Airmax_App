import { invoiceApiService } from '@/services/api/invoice/invoice.service';
import { liveCheckoutApiService } from '@/services/api/payment/checkout.live.service';
import { paymentApiService } from '@/services/api/payment/payment.service';
import {
  createBillingCenterService,
  type CheckoutGateway,
} from './billingServiceFactory';
import { presentStripeCheckout } from './stripeCheckout';

export const liveCheckoutGateway: CheckoutGateway = {
  async isEnabled() {
    const config = await liveCheckoutApiService.getCheckoutConfig();
    return config.enabled;
  },
  async pay(invoiceId) {
    const session =
      await liveCheckoutApiService.startInvoiceCheckout(invoiceId);
    await presentStripeCheckout(session);
    return session.paymentId;
  },
};

export const liveBillingCenterService = createBillingCenterService(
  invoiceApiService,
  paymentApiService,
  undefined,
  [],
  liveCheckoutGateway,
);
