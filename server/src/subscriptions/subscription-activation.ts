import {
  type Prisma,
  SubscriptionHistoryType,
  SubscriptionStatus,
} from '@prisma/client';

/**
 * A settled invoice starts service: activate its PENDING subscription once
 * the start date has arrived. Cancelled, suspended and expired subscriptions
 * are never revived by a payment. Must run in the payment's transaction.
 */
export async function activateSubscriptionAfterPayment(
  tx: Prisma.TransactionClient,
  input: {
    invoiceId: string;
    paymentId: string;
    actorId?: string;
    event: string;
  },
): Promise<boolean> {
  const invoice = await tx.invoice.findUniqueOrThrow({
    where: { id: input.invoiceId },
    select: { subscriptionId: true, customerId: true },
  });
  await tx.$queryRaw`SELECT "id" FROM "Subscription" WHERE "id" = ${invoice.subscriptionId}::uuid FOR UPDATE`;
  const subscription = await tx.subscription.findUniqueOrThrow({
    where: { id: invoice.subscriptionId },
  });
  const now = new Date();
  if (
    subscription.customerId !== invoice.customerId ||
    subscription.status !== SubscriptionStatus.PENDING ||
    subscription.startsAt > now ||
    (subscription.endsAt !== null && subscription.endsAt <= now)
  )
    return false;
  await tx.subscription.update({
    where: { id: subscription.id },
    data: {
      status: SubscriptionStatus.ACTIVE,
      history: {
        create: {
          type: SubscriptionHistoryType.STATUS_CHANGED,
          actorId: input.actorId,
          previousStatus: SubscriptionStatus.PENDING,
          currentStatus: SubscriptionStatus.ACTIVE,
          metadata: { event: input.event, paymentId: input.paymentId },
        },
      },
    },
  });
  return true;
}
