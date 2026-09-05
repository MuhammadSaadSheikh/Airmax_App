'use client';
import Link from 'next/link';
import { ResourcePage } from '@/components/resource-page';
import { Pagination, useCursor } from '@/components/data-controls';
import { useApi } from '@/lib/use-api';
import type { Payment } from '@/lib/models';
export default function Page() {
  const page = useCursor();
  const state = useApi<Payment[]>('/admin/payments' + page.query);
  return (
    <>
      <ResourcePage
        title="Payments"
        description="Invoices, transactions and collection status"
        columns={['Invoice', 'Customer', 'Amount', 'Method', 'Status']}
        rows={(state.data ?? []).map(row => [
          row.invoiceNumber,
          row.customer.name,
          `Rs. ${row.amount}`,
          row.paymentMethod,
          row.status,
        ])}
        {...state}
        retry={state.reload}
      >
        <Link className="mb-5 block text-[#00c8ff]" href="/subscriptions">
          View subscriptions →
        </Link>
      </ResourcePage>
      <Pagination
        previous={page.previous}
        next={
          state.pagination?.nextCursor
            ? () => page.next(state.pagination!.nextCursor!)
            : undefined
        }
        disabled={state.loading}
      />
    </>
  );
}
