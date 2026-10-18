import type { InvoiceApiService } from '@/services/api/invoice/invoice.models';
import type { PaymentApiService } from '@/services/api/payment/payment.models';
import {
  createBillingCenterService,
  PROVIDER_CARD_METHOD_ID,
  type CheckoutGateway,
} from '@/services/billing/billingServiceFactory';
import { PaymentCancelledError } from '@/services/billing/checkoutErrors';
import type { Payment, PaymentStatus } from '@/services/billing/models';

const invoices = {
  getCustomerInvoices: jest.fn(async () => []),
  getInvoiceById: jest.fn(async () => undefined),
} as unknown as InvoiceApiService;

function payment(status: PaymentStatus): Payment {
  return {
    id: 'payment-1',
    invoiceId: 'invoice-1',
    customerId: 'customer-1',
    amount: 2500,
    method: 'STRIPE_CARD',
    date: '2026-10-18T10:00:00.000Z',
    status,
    reference: 'pi_123',
    externalReference: 'pi_123',
    attempts: [],
    processedAt: status === 'completed' ? '2026-10-18T10:00:03.000Z' : null,
    refundedAt: null,
  };
}

function paymentsReturning(...statuses: PaymentStatus[]) {
  const getPaymentById = jest.fn();
  statuses.forEach(status =>
    getPaymentById.mockResolvedValueOnce(payment(status)),
  );
  return {
    service: {
      initiatePayment: jest.fn(),
      getInvoicePayments: jest.fn(async () => []),
      getPaymentById,
    } as unknown as PaymentApiService,
    getPaymentById,
  };
}

function gateway(overrides: Partial<CheckoutGateway> = {}): CheckoutGateway {
  return {
    isEnabled: jest.fn(async () => true),
    pay: jest.fn(async () => 'payment-1'),
    wait: jest.fn(async () => undefined),
    ...overrides,
  };
}

describe('provider card checkout', () => {
  it('offers no card method when the server has checkout disabled', async () => {
    const { service } = paymentsReturning();
    const billing = createBillingCenterService(
      invoices,
      service,
      undefined,
      [],
      gateway({ isEnabled: jest.fn(async () => false) }),
    );

    await expect(billing.getPaymentMethods('customer-1')).resolves.toEqual([]);
  });

  it('offers the provider card as the default method when enabled', async () => {
    const { service } = paymentsReturning();
    const billing = createBillingCenterService(
      invoices,
      service,
      undefined,
      [],
      gateway(),
    );

    const methods = await billing.getPaymentMethods('customer-1');

    expect(methods).toEqual([
      expect.objectContaining({
        id: PROVIDER_CARD_METHOD_ID,
        type: 'card',
        isDefault: true,
      }),
    ]);
  });

  it('pays through the gateway and waits for webhook settlement', async () => {
    const { service, getPaymentById } = paymentsReturning(
      'pending',
      'pending',
      'completed',
    );
    const checkout = gateway();
    const billing = createBillingCenterService(
      invoices,
      service,
      undefined,
      [],
      checkout,
    );

    const receipt = await billing.processPayment(
      'invoice-1',
      PROVIDER_CARD_METHOD_ID,
    );

    expect(checkout.pay).toHaveBeenCalledWith('invoice-1');
    expect(getPaymentById).toHaveBeenCalledTimes(3);
    expect(service.initiatePayment).not.toHaveBeenCalled();
    expect(receipt).toEqual(
      expect.objectContaining({
        transactionId: 'payment-1',
        status: 'completed',
        reference: 'pi_123',
      }),
    );
  });

  it('returns a pending receipt when settlement is slower than the poll window', async () => {
    const { service, getPaymentById } = paymentsReturning(
      'pending',
      'pending',
      'pending',
      'pending',
      'pending',
    );
    const billing = createBillingCenterService(
      invoices,
      service,
      undefined,
      [],
      gateway(),
    );

    const receipt = await billing.processPayment(
      'invoice-1',
      PROVIDER_CARD_METHOD_ID,
    );

    expect(getPaymentById).toHaveBeenCalledTimes(5);
    expect(receipt.status).toBe('pending');
  });

  it('propagates a cancelled sheet without fetching a receipt', async () => {
    const { service, getPaymentById } = paymentsReturning();
    const billing = createBillingCenterService(
      invoices,
      service,
      undefined,
      [],
      gateway({
        pay: jest.fn(async () => {
          throw new PaymentCancelledError();
        }),
      }),
    );

    await expect(
      billing.processPayment('invoice-1', PROVIDER_CARD_METHOD_ID),
    ).rejects.toBeInstanceOf(PaymentCancelledError);
    expect(getPaymentById).not.toHaveBeenCalled();
  });
});
