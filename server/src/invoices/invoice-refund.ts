import {
  InvoiceEventType,
  InvoiceStatus,
  PaymentStatus,
  type Prisma,
} from '@prisma/client';

/**
 * After a full refund the invoice is owed again: reopen a PAID invoice as
 * PENDING (or OVERDUE once past due) unless another payment still covers it.
 * Subscription status is left to the billing automation's overdue rules.
 * Must run inside the transaction that marked the payment REFUNDED.
 */
export async function reopenInvoiceAfterRefund(
  tx: Prisma.TransactionClient,
  input: { invoiceId: string; paymentId: string; actorId?: string },
): Promise<InvoiceStatus | null> {
  await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${input.invoiceId}::uuid FOR UPDATE`;
  const invoice = await tx.invoice.findUniqueOrThrow({
    where: { id: input.invoiceId },
    select: { status: true, dueAt: true },
  });
  if (invoice.status !== InvoiceStatus.PAID) return null;
  const stillPaid = await tx.payment.count({
    where: {
      invoiceId: input.invoiceId,
      status: PaymentStatus.SUCCESS,
      id: { not: input.paymentId },
    },
  });
  if (stillPaid > 0) return null;
  const next =
    invoice.dueAt.getTime() < Date.now()
      ? InvoiceStatus.OVERDUE
      : InvoiceStatus.PENDING;
  await tx.invoice.update({
    where: { id: input.invoiceId },
    data: {
      status: next,
      paidAt: null,
      events: {
        create: {
          type: InvoiceEventType.STATUS_CHANGED,
          actorId: input.actorId,
          previousStatus: InvoiceStatus.PAID,
          currentStatus: next,
          metadata: { event: 'PAYMENT_REFUNDED', paymentId: input.paymentId },
        },
      },
    },
  });
  return next;
}
