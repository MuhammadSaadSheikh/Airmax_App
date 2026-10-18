import { apiRequest } from '../client';
import type {
  CheckoutApiService,
  CheckoutConfigDto,
  CheckoutSessionDto,
} from './payment.models';

export const liveCheckoutApiService: CheckoutApiService = {
  getCheckoutConfig() {
    return apiRequest<CheckoutConfigDto>('/checkout/config');
  },

  startInvoiceCheckout(invoiceId: string) {
    return apiRequest<CheckoutSessionDto>(
      `/checkout/invoices/${encodeURIComponent(invoiceId)}`,
      { method: 'POST' },
    );
  },
};
