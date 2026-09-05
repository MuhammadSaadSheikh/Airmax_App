'use client';
import { ResourcePage } from '@/components/resource-page';
import { Pagination, useCursor } from '@/components/data-controls';
import { useApi } from '@/lib/use-api';
import type { Subscription } from '@/lib/models';
export default function Page() {
  const page = useCursor();
  const state = useApi<Subscription[]>('/admin/subscriptions' + page.query);
  return (
    <>
      <ResourcePage
        title="Subscriptions"
        description="Service and subscription status"
        columns={['Customer', 'Package', 'Price', 'Status', 'Ends']}
        rows={(state.data ?? []).map(row => [
          row.customer.name,
          row.package.name,
          `Rs. ${row.package.price}`,
          row.status,
          row.endsAt ?? '—',
        ])}
        {...state}
        retry={state.reload}
      />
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
