import {
  createBillingCenterService,
  NoCurrentInvoiceError,
} from '../src/services/billing/billingServiceFactory';
import { apiErrorForResponse } from '../src/services/api/apiError';

describe('Phase 4.5 live billing and error contracts', () => {
  const invoices = {
    getCustomerInvoices: jest.fn(),
    getInvoiceById: jest.fn(),
  };
  const payments = {
    initiatePayment: jest.fn(),
    getPaymentById: jest.fn(),
    getInvoicePayments: jest.fn(),
  };
  const service = createBillingCenterService(invoices, payments);
  beforeEach(() => jest.clearAllMocks());
  it('has no sample saved cards or wallets without a backend contract', async () => {
    await expect(service.getPaymentMethods('customer')).resolves.toEqual([]);
    await expect(
      service.processPayment('invoice', 'card-4242'),
    ).rejects.toThrow('unavailable');
    expect(payments.initiatePayment).not.toHaveBeenCalled();
  });
  it('distinguishes an empty invoice list from an infrastructure error', async () => {
    invoices.getCustomerInvoices.mockResolvedValue([]);
    await expect(service.getCurrentBill('customer')).rejects.toBeInstanceOf(
      NoCurrentInvoiceError,
    );
    invoices.getCustomerInvoices.mockRejectedValue(
      new Error('Network unavailable'),
    );
    await expect(service.getCurrentBill('customer')).rejects.toThrow(
      'Network unavailable',
    );
  });
  it('sanitizes unexpected server errors while preserving their request ID', () => {
    const error = apiErrorForResponse(503, {
      data: null,
      meta: { requestId: 'req-45' },
      errors: [
        {
          code: 'DATABASE_ERROR',
          message: 'postgres://secret',
          details: { password: 'secret' },
        },
      ],
    });
    expect(error.requestId).toBe('req-45');
    expect(JSON.stringify(error)).not.toContain('secret');
    expect(error.message).not.toContain('postgres');
  });
});
