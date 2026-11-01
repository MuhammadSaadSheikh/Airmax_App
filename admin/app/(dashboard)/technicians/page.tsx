'use client';
import { useState } from 'react';
import { ResourcePage } from '@/components/resource-page';
import {
  buttonClass,
  fieldClass,
  linkButtonClass,
} from '@/components/data-controls';
import { api } from '@/lib/api';
import { useAction } from '@/lib/use-action';
import { useApi } from '@/lib/use-api';
import type { ServiceArea, Technician } from '@/lib/models';

const STATUSES = ['AVAILABLE', 'BUSY', 'OFFLINE', 'ON_LEAVE', 'INACTIVE'];

export default function Page() {
  const state = useApi<Technician[]>('/technicians');
  const areas = useApi<ServiceArea[]>('/technicians/service-areas');
  const action = useAction();
  const [editing, setEditing] = useState<Technician | 'new' | null>(null);

  const changeStatus = (technician: Technician, status: string) =>
    void action.run(
      () =>
        api(`/technicians/${technician.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }),
      state.reload,
    );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const form = new FormData(event.currentTarget);
    const area = String(form.get('serviceAreaId') ?? '');
    const body = {
      name: String(form.get('name')).trim(),
      phone: String(form.get('phone')).trim(),
      ...(area ? { serviceAreaId: area } : {}),
      ...(editing === 'new'
        ? { employeeNumber: String(form.get('employeeNumber')).trim() }
        : {}),
    };
    await action.run(
      () =>
        api(editing === 'new' ? '/technicians' : `/technicians/${editing.id}`, {
          method: editing === 'new' ? 'POST' : 'PATCH',
          body: JSON.stringify(body),
        }),
      () => {
        setEditing(null);
        state.reload();
      },
    );
  }

  const current = editing && editing !== 'new' ? editing : undefined;
  return (
    <>
      <ResourcePage
        title="Technicians"
        description="Field team, coverage and availability"
        action="Add technician"
        onAction={() => setEditing('new')}
        columns={['Name', 'Employee', 'Phone', 'Area', 'Work orders', 'Status']}
        rows={(state.data ?? []).map(row => [
          <button
            key={row.id}
            onClick={() => setEditing(row)}
            className={linkButtonClass}
          >
            {row.name}
          </button>,
          row.employeeNumber,
          row.phone ?? '—',
          row.serviceArea
            ? `${row.serviceArea.city} · ${row.serviceArea.name}`
            : 'Unassigned',
          String(row.workOrderCount ?? 0),
          <select
            key={`${row.id}-status`}
            aria-label={`Status for ${row.name}`}
            value={row.status}
            disabled={action.busy}
            onChange={event => changeStatus(row, event.target.value)}
            className="rounded-lg border border-slate-200 bg-white p-2"
          >
            {STATUSES.map(status => (
              <option key={status}>{status}</option>
            ))}
          </select>,
        ])}
        {...state}
        retry={state.reload}
      >
        {action.error && !editing && (
          <p role="alert" className="mb-5 text-rose-600">
            {action.error}
          </p>
        )}
      </ResourcePage>
      {editing && (
        <form
          key={current?.id ?? 'new'}
          onSubmit={save}
          className="panel mt-6 space-y-4 p-6"
        >
          <h2 className="font-bold">
            {current ? `Edit ${current.name}` : 'Add technician'}
          </h2>
          {!current && (
            <label className="block">
              Employee number
              <input
                id="technician-employee"
                name="employeeNumber"
                required
                maxLength={32}
                className={fieldClass}
              />
            </label>
          )}
          <label className="block">
            Name
            <input
              id="technician-name"
              name="name"
              required
              minLength={2}
              maxLength={100}
              defaultValue={current?.name}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Phone (international format, e.g. +923001234567)
            <input
              id="technician-phone"
              name="phone"
              type="tel"
              required
              maxLength={32}
              defaultValue={current?.phone}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Service area
            <select
              id="technician-area"
              name="serviceAreaId"
              defaultValue={current?.serviceAreaId ?? ''}
              className={fieldClass}
            >
              <option value="">Unassigned</option>
              {(areas.data ?? []).map(area => (
                <option key={area.id} value={area.id}>
                  {area.city} · {area.name}
                </option>
              ))}
            </select>
          </label>
          {action.error && (
            <p role="alert" className="text-rose-600">
              {action.error}
            </p>
          )}
          <div className="flex gap-4">
            <button disabled={action.busy} className={buttonClass}>
              {action.busy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="font-bold text-slate-500"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </>
  );
}
