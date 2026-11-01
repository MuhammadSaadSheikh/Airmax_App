'use client';
import { ResourcePage } from '@/components/resource-page';
import { Pagination, useCursor } from '@/components/data-controls';
import { useApi } from '@/lib/use-api';
import type { Audit } from '@/lib/models';
import { formatDateTime } from '@/lib/format';
export default function Page() {
  const page = useCursor();
  const state = useApi<Audit[]>('/admin/audit' + page.query);
  return (
    <>
      <ResourcePage
        title="Audit"
        description="Recorded backend activity"
        columns={['Action', 'Entity', 'Record', 'Actor', 'Time']}
        rows={(state.data ?? []).map(row => [
          row.action,
          row.entityType,
          row.entityId,
          row.actor?.name ?? 'System',
          formatDateTime(row.createdAt),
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
