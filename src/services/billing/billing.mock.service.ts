import type { PaymentMethod } from './models';
import { mockCustomerRepository } from '@/services/api/customers.mock.repository';
import { mockInvoiceApiService } from '@/services/api/invoice/invoice.mock.service';
import { resolveMockCustomer } from '@/services/api/mockCustomerContext';
import { mockPaymentApiService } from '@/services/api/payment/payment.mock.service';
import { createBillingCenterService } from './billingServiceFactory';

const methods: PaymentMethod[] = [
  {
    id: 'card-4242',
    type: 'card',
    name: 'Visa',
    detail: '•••• 4242',
    isDefault: true,
  },
  {
    id: 'wallet-8831',
    type: 'wallet',
    name: 'JazzCash',
    detail: '•••• 8831',
    isDefault: false,
  },
  {
    id: 'bank',
    type: 'bank',
    name: 'Bank transfer',
    detail: 'Secure account transfer',
    isDefault: false,
  },
];

function resolveMockCustomerId(reference: string): string {
  return (
    mockCustomerRepository.getById(reference)?.id ??
    resolveMockCustomer(reference).id
  );
}

export const mockBillingCenterService = createBillingCenterService(
  mockInvoiceApiService,
  mockPaymentApiService,
  resolveMockCustomerId,
  methods,
);
