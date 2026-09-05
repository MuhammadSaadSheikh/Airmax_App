'use client';
import Link from 'next/link';
import { ResourcePage } from '@/components/resource-page';
import { Pagination, useCursor } from '@/components/data-controls';
import { useApi } from '@/lib/use-api';
import type { Complaint } from '@/lib/models';
export default function Page() {
  const page = useCursor();
  const state = useApi<Complaint[]>('/admin/complaints' + page.query);
  return (
    <>
      <ResourcePage
        title="Complaints"
        description="Assignment, progress and resolution"
        columns={['Ticket', 'Customer', 'Issue', 'Technician', 'Status']}
        rows={(state.data ?? []).map(row => [
          <Link
            key={row.id}
            href={`/complaints/${row.id}`}
            className="text-[#00c8ff]"
          >
            {row.ticketNumber}
          </Link>,
          row.customer.name,
          row.title ?? row.category,
          row.technician?.name ?? 'Unassigned',
          row.status,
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
