import type { InvoiceApiService } from '@/services/api/invoice/invoice.models';
import type { PaymentApiService } from '@/services/api/payment/payment.models';
import type { BillingService } from './billingService';
import type { Invoice, PaymentMethod, CurrentBillSnapshot } from './models';

function billingCycleLabel(value: string): string {
  return value
    .split('-')
    .map(part => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

export function createPaymentIdempotencyKey(): string {
  return `mobile-payment-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 12)}`;
}

export class NoCurrentInvoiceError extends Error {
  constructor() {
    super('No current invoice is available.');
  }
}

export function buildCurrentBill(
  customerInvoices: Invoice[],
): CurrentBillSnapshot {
  const current =
    customerInvoices.find(
      invoice => invoice.status === 'pending' || invoice.status === 'overdue',
    ) ?? customerInvoices.find(invoice => invoice.status !== 'cancelled');
  if (!current) throw new NoCurrentInvoiceError();
  const dueTime = new Date(current.dueDate).getTime();
  const daysRemaining = Number.isFinite(dueTime)
    ? Math.max(0, Math.ceil((dueTime - Date.now()) / 86_400_000))
    : 0;
  return {
    invoice: current,
    summary: {
      currentAmount:
        current.status === 'pending' || current.status === 'overdue'
          ? current.amount
          : 0,
      dueDate: current.dueDate,
      status: current.status,
      nextBillingDate: current.billingEnd,
      daysRemaining,
      billingCycle: billingCycleLabel(current.billingPeriod),
      packageName: current.packageName,
      renewalStatus: 'automatic',
    },
  };
}

export function createBillingCenterService(
  invoices: InvoiceApiService,
  payments: PaymentApiService,
  resolveCustomerId: (reference: string) => string = reference => reference,
  methods: PaymentMethod[] = [],
): BillingService {
  return {
    async getCurrentBill(customerReference) {
      const customerId = resolveCustomerId(customerReference);
      const customerInvoices = await invoices.getCustomerInvoices(customerId);
      return buildCurrentBill(customerInvoices);
    },

    async getInvoices(customerReference) {
      return invoices.getCustomerInvoices(resolveCustomerId(customerReference));
    },

    async getInvoice(id) {
      return invoices.getInvoiceById(id);
    },

    async getPaymentHistory(customerReference) {
      const customerInvoices = await invoices.getCustomerInvoices(
        resolveCustomerId(customerReference),
      );
      const history = await Promise.all(
        customerInvoices.map(invoice =>
          payments.getInvoicePayments(invoice.id),
        ),
      );
      return history
        .flat()
        .sort(
          (left, right) =>
            new Date(right.date).getTime() - new Date(left.date).getTime(),
        );
    },

    async getPaymentMethods() {
      return methods.map(method => ({ ...method }));
    },

    async processPayment(invoiceId, methodId, idempotencyKey) {
      const method = methods.find(item => item.id === methodId);
      if (!method)
        throw new Error(
          'Payment initiation is unavailable without a configured payment method.',
        );
      const payment = await payments.initiatePayment({
        invoiceId,
        paymentMethod:
          method.type === 'card'
            ? 'CARD'
            : method.type === 'wallet'
              ? 'WALLET'
              : 'BANK_TRANSFER',
        idempotencyKey: idempotencyKey ?? createPaymentIdempotencyKey(),
        metadata: { channel: 'airmax-mobile' },
      });
      return {
        transactionId: payment.id,
        invoiceId: payment.invoiceId,
        amount: payment.amount,
        method: `${method.name} ${method.detail}`,
        paidAt: payment.processedAt ?? payment.date,
        reference: payment.reference,
        status: payment.status,
      };
    },
  };
}
