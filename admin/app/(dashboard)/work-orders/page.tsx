'use client';
import { ResourcePage } from '@/components/resource-page';
import {
  linkButtonClass,
  Pagination,
  useCursor,
} from '@/components/data-controls';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/use-action';
import { useApi } from '@/lib/use-api';
import type { WorkOrder } from '@/lib/models';

// The next steps each status allows; the API enforces the same transitions.
const NEXT: Record<string, [action: string, label: string][]> = {
  ASSIGNED: [
    ['accept', 'Accept'],
    ['cancel', 'Cancel'],
  ],
  ACCEPTED: [
    ['start', 'Start'],
    ['cancel', 'Cancel'],
  ],
  IN_PROGRESS: [
    ['complete', 'Complete'],
    ['cancel', 'Cancel'],
  ],
};

export default function Page() {
  const page = useCursor();
  const state = useApi<WorkOrder[]>('/technicians/work-orders' + page.query);
  const action = useAction();

  const run = (order: WorkOrder, step: string) =>
    void action.run(
      () =>
        api(`/work-orders/${order.id}/${step}`, {
          method: 'PATCH',
          body: '{}',
        }),
      state.reload,
    );

  return (
    <>
      <ResourcePage
        title="Work orders"
        description="Field jobs created from complaint assignments"
        columns={[
          'Work order',
          'Customer',
          'Technician',
          'Assigned',
          'Status',
          'Actions',
        ]}
        rows={(state.data ?? []).map(row => [
          row.number,
          row.customer.name,
          row.technician.name,
          formatDate(row.assignedAt),
          row.status,
          <div key={row.id} className="flex flex-wrap gap-3">
            {(NEXT[row.status] ?? []).map(([step, label]) => (
              <button
                key={step}
                disabled={action.busy}
                onClick={() => run(row, step)}
                className={
                  step === 'cancel'
                    ? `${linkButtonClass} text-rose-600`
                    : linkButtonClass
                }
              >
                {label}
              </button>
            ))}
          </div>,
        ])}
        {...state}
        retry={state.reload}
      >
        {action.error && (
          <p role="alert" className="mb-5 text-rose-600">
            {action.error}
          </p>
        )}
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
