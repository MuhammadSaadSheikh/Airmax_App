import { environment } from '@/config/environment';
import { liveAdmin } from './admin.live';
import { mockDelay } from './client';
import { mapBillingSummary, mapInvoice, mapPayment } from './billing.mapper';
import { mockBillingRepository } from './billing.mock.repository';
import type {
  AdminBillingSummary,
  AdminInvoice,
  AdminPayment,
  MarkInvoicePaidInput,
  RecordPaymentInput,
} from './billing.models';

function mapRepositoryInvoice(id: string): AdminInvoice {
  const invoice = mockBillingRepository.getInvoiceById(id);
  if (!invoice) throw new Error('Invoice not found');
  return mapInvoice(
    invoice,
    mockBillingRepository.getInvoicePayments(invoice.id),
  );
}

export const adminBillingService = {
  async getInvoices(): Promise<AdminInvoice[]> {
    if (!environment.useMockApi) return liveAdmin.listInvoices();
    await mockDelay();
    return mockBillingRepository
      .listInvoices()
      .map(invoice =>
        mapInvoice(
          invoice,
          mockBillingRepository.getInvoicePayments(invoice.id),
        ),
      );
  },

  async getInvoiceById(id: string): Promise<AdminInvoice> {
    if (!environment.useMockApi) return liveAdmin.getInvoice(id);
    await mockDelay();
    return mapRepositoryInvoice(id);
  },

  async getCustomerInvoices(customerId: string): Promise<AdminInvoice[]> {
    if (!environment.useMockApi) return liveAdmin.customerInvoices(customerId);
    await mockDelay();
    return mockBillingRepository
      .getCustomerInvoices(customerId)
      .map(invoice =>
        mapInvoice(
          invoice,
          mockBillingRepository.getInvoicePayments(invoice.id),
        ),
      );
  },

  async getPayments(): Promise<AdminPayment[]> {
    if (!environment.useMockApi) return liveAdmin.listPayments();
    await mockDelay();
    return mockBillingRepository.listPayments().map(mapPayment);
  },

  async getPaymentById(id: string): Promise<AdminPayment> {
    if (!environment.useMockApi) return liveAdmin.getPayment(id);
    await mockDelay();
    const payment = mockBillingRepository.getPaymentById(id);
    if (!payment) throw new Error('Payment not found');
    return mapPayment(payment);
  },

  async recordPayment(input: RecordPaymentInput): Promise<AdminPayment> {
    if (!environment.useMockApi) return liveAdmin.recordPayment(input);
    await mockDelay(500);
    return mapPayment(mockBillingRepository.recordPayment(input));
  },

  async markInvoicePaid(
    input: string | MarkInvoicePaidInput,
  ): Promise<AdminInvoice> {
    if (!environment.useMockApi)
      return liveAdmin.markInvoicePaid(
        typeof input === 'string' ? input : input.invoiceId,
      );
    await mockDelay(500);
    const invoiceId = typeof input === 'string' ? input : input.invoiceId;
    mockBillingRepository.markInvoicePaid({ invoiceId });
    return mapRepositoryInvoice(invoiceId);
  },

  async cancelInvoice(id: string): Promise<AdminInvoice> {
    if (!environment.useMockApi) return liveAdmin.cancelInvoice(id);
    await mockDelay(500);
    mockBillingRepository.cancelInvoice(id);
    return mapRepositoryInvoice(id);
  },

  async getBillingSummary(): Promise<AdminBillingSummary> {
    if (!environment.useMockApi) return liveAdmin.billingSummary();
    await mockDelay();
    return mapBillingSummary(mockBillingRepository.getSummary());
  },
};
