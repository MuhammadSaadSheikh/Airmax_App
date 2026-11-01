'use client';
import { use, useState } from 'react';
import { ResourcePage } from '@/components/resource-page';
import { buttonClass, fieldClass } from '@/components/data-controls';
import { useApi } from '@/lib/use-api';
import { api } from '@/lib/api';
import { useAction } from '@/lib/use-action';
import type { ComplaintDetail, Technician } from '@/lib/models';
// The detail response carries assignments, not a flat technician field.
function currentTechnician(complaint: ComplaintDetail) {
  return complaint.assignments.find(item =>
    ['ASSIGNED', 'ACCEPTED', 'ACTIVE'].includes(item.status),
  )?.technician?.name;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const state = useApi<ComplaintDetail>(`/admin/complaints/${id}`);
  const technicians = useApi<Technician[]>('/technicians');
  const assignment = useAction();
  async function assign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const notes = String(form.get('notes') ?? '').trim();
    await assignment.run(
      () =>
        api(`/complaints/${id}/assign-technician`, {
          method: 'POST',
          body: JSON.stringify({
            technicianId: form.get('technicianId'),
            ...(notes ? { notes } : {}),
          }),
        }),
      state.reload,
    );
  }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api(`/admin/complaints/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: form.get('status'),
          reason: form.get('reason'),
        }),
      });
      state.reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ResourcePage
        title={
          state.data
            ? `Complaint ${state.data.ticketNumber}`
            : 'Complaint detail'
        }
        description="Customer service record"
        columns={['Customer', 'Issue', 'Description', 'Status']}
        rows={
          state.data
            ? [
                [
                  state.data.customer.name,
                  state.data.title ?? state.data.category,
                  state.data.description,
                  state.data.status,
                ],
              ]
            : []
        }
        {...state}
        retry={state.reload}
      />
      {state.data && (
        <>
          <form
            key={state.data.status}
            className="panel mt-6 space-y-4 p-6"
            onSubmit={submit}
          >
            <h2 className="font-bold">Update complaint status</h2>
            <label className="block">
              Status
              <select
                name="status"
                defaultValue={state.data.status}
                className={fieldClass}
              >
                {[
                  'PENDING',
                  'ASSIGNED',
                  'IN_PROGRESS',
                  'RESOLVED',
                  'CLOSED',
                ].map(status => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
            <label className="block">
              Reason
              <input name="reason" maxLength={1000} className={fieldClass} />
            </label>
            {error && (
              <p role="alert" className="text-rose-600">
                {error}
              </p>
            )}
            <button disabled={busy} className={buttonClass}>
              {busy ? 'Updating…' : 'Update status'}
            </button>
          </form>
          <form className="panel mt-6 space-y-4 p-6" onSubmit={assign}>
            <h2 className="font-bold">Assign technician</h2>
            <p className="muted text-sm">
              Currently: {currentTechnician(state.data) ?? 'Unassigned'}
            </p>
            <label className="block">
              Technician
              <select
                id="assign-technician"
                name="technicianId"
                required
                className={fieldClass}
              >
                {(technicians.data ?? [])
                  .filter(technician => technician.status !== 'INACTIVE')
                  .map(technician => (
                    <option key={technician.id} value={technician.id}>
                      {technician.name} · {technician.employeeNumber} ·{' '}
                      {technician.status}
                    </option>
                  ))}
              </select>
            </label>
            <label className="block">
              Notes for the technician
              <input
                id="assign-notes"
                name="notes"
                maxLength={2000}
                className={fieldClass}
              />
            </label>
            {(assignment.error || technicians.error) && (
              <p role="alert" className="text-rose-600">
                {assignment.error || technicians.error}
              </p>
            )}
            <button
              disabled={assignment.busy || !technicians.data?.length}
              className={buttonClass}
            >
              {assignment.busy ? 'Assigning…' : 'Assign technician'}
            </button>
          </form>
          <section className="panel mt-6 p-6">
            <h2 className="font-bold">Work orders</h2>
            {state.data.workOrders.length ? (
              state.data.workOrders.map(order => (
                <p key={order.id} className="mt-3">
                  {order.number}: {order.status}
                </p>
              ))
            ) : (
              <p className="muted mt-3">No work orders assigned.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
