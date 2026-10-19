import { memo } from 'react';
import { StatusBadge } from '@/components';
import type { BillingStatus, PaymentStatus } from '@/services/billing';

function PaymentStatusBadgeComponent({
  status,
  onAccent = false,
}: {
  status: BillingStatus | PaymentStatus;
  onAccent?: boolean;
}) {
  const tone =
    status === 'paid' || status === 'completed'
      ? 'success'
      : status === 'pending'
        ? 'warning'
        : 'danger';
  return <StatusBadge label={status} tone={tone} onAccent={onAccent} />;
}
export const PaymentStatusBadge = memo(PaymentStatusBadgeComponent);
