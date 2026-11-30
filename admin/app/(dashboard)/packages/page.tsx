'use client';
import { useState } from 'react';
import { ResourcePage } from '@/components/resource-page';
import {
  buttonClass,
  fieldClass,
  linkButtonClass,
  Pagination,
  useCursor,
} from '@/components/data-controls';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import type { Package } from '@/lib/models';
export default function Page() {
  const page = useCursor();
  const state = useApi<Package[]>('/admin/packages' + page.query);
  const [editing, setEditing] = useState<Package | 'new' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    const routerProfile = String(form.get('routerProfile') ?? '').trim();
    try {
      await api(
        editing === 'new' ? '/admin/packages' : `/admin/packages/${editing.id}`,
        {
          method: editing === 'new' ? 'POST' : 'PATCH',
          body: JSON.stringify({
            name: form.get('name'),
            speedMbps: Number(form.get('speedMbps')),
            price: Number(form.get('price')),
            billingPeriod: form.get('billingPeriod'),
            // Empty clears it on edit; a new package simply has none.
            ...(routerProfile
              ? { routerProfile }
              : editing === 'new'
                ? {}
                : { routerProfile: null }),
          }),
        },
      );
      setEditing(null);
      state.reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }
  // Inactive packages stay on existing subscriptions but cannot be chosen anew.
  async function toggle(item: Package) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(
        `/packages/${item.id}/${item.status === 'ACTIVE' ? 'deactivate' : 'activate'}`,
        { method: 'PATCH', body: '{}' },
      );
      state.reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  }
  const current = editing && editing !== 'new' ? editing : undefined;
  return (
    <>
      <ResourcePage
        title="Packages"
        description="Speed profiles and pricing"
        action="Create package"
        onAction={() => {
          setError('');
          setEditing('new');
        }}
        columns={[
          'Name',
          'Speed',
          'Router profile',
          'Price',
          'Billing period',
          'Status',
          '',
        ]}
        rows={(state.data ?? []).map(row => [
          <button
            key={row.id}
            className="text-blue-600"
            onClick={() => {
              setError('');
              setEditing(row);
            }}
          >
            {row.name}
          </button>,
          `${row.speedMbps} Mbps`,
          row.routerProfile ?? 'Not set',
          `Rs. ${row.price}`,
          row.billingPeriod,
          row.status,
          <button
            key={`${row.id}-toggle`}
            disabled={busy}
            onClick={() => void toggle(row)}
            className={linkButtonClass}
          >
            {row.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
          </button>,
        ])}
        {...state}
        retry={state.reload}
      >
        {error && !editing && (
          <p role="alert" className="mb-5 text-rose-600">
            {error}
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
      {editing && (
        <form
          key={current?.id ?? 'new'}
          onSubmit={save}
          className="panel mt-5 space-y-4 p-6"
        >
          <h2 className="text-lg font-bold">
            {current ? 'Edit package' : 'Create package'}
          </h2>
          <label className="block">
            Name
            <input
              name="name"
              required
              minLength={2}
              maxLength={100}
              defaultValue={current?.name}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Speed (Mbps)
            <input
              name="speedMbps"
              type="number"
              required
              min={1}
              max={100000}
              defaultValue={current?.speedMbps}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Price (Rs.)
            <input
              name="price"
              type="number"
              required
              min="0.01"
              step="0.01"
              defaultValue={current?.price}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Billing period
            <select
              name="billingPeriod"
              defaultValue={current?.billingPeriod ?? 'MONTHLY'}
              className={fieldClass}
            >
              {['MONTHLY', 'QUARTERLY', 'SEMI_ANNUAL', 'ANNUAL'].map(value => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="block">
            Router profile (PPP profile name on the MikroTik, e.g. 25M)
            <input
              name="routerProfile"
              defaultValue={current?.routerProfile ?? ''}
              maxLength={64}
              pattern="[A-Za-z0-9._@\-]{1,64}"
              className={fieldClass}
            />
          </label>
          {error && (
            <p role="alert" className="text-rose-600">
              {error}
            </p>
          )}
          <button disabled={busy} className={buttonClass}>
            {busy ? 'Saving…' : 'Save package'}
          </button>
          <button
            type="button"
            disabled={busy}
            className="ml-5"
            onClick={() => setEditing(null)}
          >
            Cancel
          </button>
        </form>
      )}
    </>
  );
}
