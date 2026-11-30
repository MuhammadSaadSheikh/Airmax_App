import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, mergeMap, type Observable } from 'rxjs';
import {
  type CustomerNotice,
  NotificationsService,
} from './notifications.service';

export type CustomerNoticeFactory = (
  result: never,
) => { customerId: string; notice: CustomerNotice } | null;

export const NOTIFY_CUSTOMER_KEY = 'airmax:notify-customer';

/** Tells the customer about a change after the decorated handler succeeds. */
export const NotifyCustomer = (factory: CustomerNoticeFactory) =>
  SetMetadata(NOTIFY_CUSTOMER_KEY, factory);

const amount = (value: unknown) =>
  `PKR ${Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
const day = (value: unknown) =>
  new Date(value as string).toISOString().slice(0, 10);
const words = (value: string) => value.toLowerCase().replace(/_/g, ' ');

type InvoiceResult = {
  id: string;
  customerId: string;
  invoiceNumber: string;
  amount: string;
  dueDate: Date;
  status: string;
};
type ComplaintResult = {
  id: string;
  customerId: string;
  ticketNumber: number;
  status: string;
};

// A DRAFT is the office's working copy: the customer hears about an invoice
// once, when it is issued (created as PENDING or moved to PENDING).
export const invoiceIssued = (invoice: InvoiceResult) =>
  invoice.status === 'DRAFT'
    ? null
    : {
        customerId: invoice.customerId,
        notice: {
          kind: 'billing' as const,
          title: `New invoice ${invoice.invoiceNumber}`,
          message: `${amount(invoice.amount)} is due on ${day(invoice.dueDate)}.`,
          data: { invoiceId: invoice.id },
        },
      };

export const invoiceStatusChanged = (invoice: InvoiceResult) => {
  if (invoice.status === 'DRAFT') return null;
  if (invoice.status === 'PENDING') return invoiceIssued(invoice);
  return {
    customerId: invoice.customerId,
    notice: {
      kind: 'billing' as const,
      title: `Invoice ${invoice.invoiceNumber} ${words(invoice.status)}`,
      message: `Your invoice ${invoice.invoiceNumber} is now ${words(invoice.status)}.`,
      data: { invoiceId: invoice.id, status: invoice.status },
    },
  };
};

export const complaintUpdated = (complaint: ComplaintResult) => ({
  customerId: complaint.customerId,
  notice: {
    kind: 'complaint' as const,
    title: `Complaint #${complaint.ticketNumber} updated`,
    message: `Your complaint is now ${words(complaint.status)}.`,
    data: { complaintId: complaint.id, status: complaint.status },
  },
});

type PaymentResult = {
  id: string;
  invoiceId: string;
  customerId: string;
  amount: string;
  status: string;
};

// Office-recorded payments and refunds; Stripe events notify from the webhook.
export const paymentChanged = (payment: PaymentResult) => {
  const notice =
    payment.status === 'SUCCESS'
      ? {
          title: 'Payment received',
          message: `${amount(payment.amount)} was received and applied to your invoice.`,
        }
      : payment.status === 'REFUNDED'
        ? {
            title: 'Refund completed',
            message: `${amount(payment.amount)} was refunded.`,
          }
        : null;
  return notice
    ? {
        customerId: payment.customerId,
        notice: {
          kind: 'billing' as const,
          ...notice,
          data: { paymentId: payment.id, invoiceId: payment.invoiceId },
        },
      }
    : null;
};

/** A notification failure never fails the change the customer is told about. */
@Injectable()
export class NotifyCustomerInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly notifications: NotificationsService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const factory = this.reflector.get<CustomerNoticeFactory | undefined>(
      NOTIFY_CUSTOMER_KEY,
      context.getHandler(),
    );
    if (!factory) return next.handle();
    return next.handle().pipe(
      mergeMap(result =>
        from(
          (async () => {
            let target: ReturnType<CustomerNoticeFactory> = null;
            try {
              target = factory(result as never);
            } catch {
              target = null;
            }
            if (target?.customerId) {
              await this.notifications.notifyCustomerSafely(
                target.customerId,
                target.notice,
              );
            }
            return result;
          })(),
        ),
      ),
    );
  }
}
