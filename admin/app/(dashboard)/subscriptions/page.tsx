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
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/use-action';
import { useApi } from '@/lib/use-api';
import type { Package, Subscription } from '@/lib/models';

type Pending = {
  subscription: Subscription;
  kind: 'cancel' | 'package' | 'network';
};

// What the router is doing for this subscription right now.
function routerLabel(row: Subscription) {
  if (!row.pppoeUsername) return 'Not linked';
  const wanted = row.status === 'ACTIVE';
  if (row.routerEnabled === wanted) return wanted ? 'On' : 'Off';
  return wanted ? 'Turning on…' : 'Turning off…';
}

export default function Page() {
  const page = useCursor();
  const state = useApi<Subscription[]>('/admin/subscriptions' + page.query);
  const packages = useApi<Package[]>('/admin/packages?limit=100');
  const action = useAction();
  const [pending, setPending] = useState<Pending>();

  const setStatus = (
    subscription: Subscription,
    change: 'activate' | 'suspend',
  ) =>
    void action.run(
      () =>
        api(`/subscriptions/${subscription.id}/${change}`, {
          method: 'PATCH',
          body: '{}',
        }),
      state.reload,
    );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) return;
    const form = new FormData(event.currentTarget);
    const reason = String(form.get('reason') ?? '').trim();
    const username = String(form.get('pppoeUsername') ?? '').trim();
    const body =
      pending.kind === 'network'
        ? { pppoeUsername: username || null }
        : pending.kind === 'package'
          ? { packageId: form.get('packageId'), ...(reason ? { reason } : {}) }
          : reason
            ? { reason }
            : {};
    await action.run(
      () =>
        api(`/subscriptions/${pending.subscription.id}/${pending.kind}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
      () => {
        setPending(undefined);
        state.reload();
      },
    );
  }

  return (
    <>
      <ResourcePage
        title="Subscriptions"
        description="Activate, suspend, change or cancel customer service. The router follows each change."
        columns={[
          'Customer',
          'Package',
          'Price',
          'Status',
          'PPPoE',
          'Router',
          'Ends',
          'Actions',
        ]}
        rows={(state.data ?? []).map(row => [
          row.customer.name,
          row.package.name,
          `Rs. ${row.package.price}`,
          row.status,
          row.pppoeUsername ?? '—',
          routerLabel(row),
          formatDate(row.endsAt),
          <div key={row.id} className="flex flex-wrap gap-3">
            {(row.status === 'PENDING' || row.status === 'SUSPENDED') && (
              <button
                disabled={action.busy}
                onClick={() => setStatus(row, 'activate')}
                className={linkButtonClass}
              >
                {row.status === 'SUSPENDED' ? 'Resume' : 'Activate'}
              </button>
            )}
            {row.status === 'ACTIVE' && (
              <button
                disabled={action.busy}
                onClick={() => setStatus(row, 'suspend')}
                className={`${linkButtonClass} text-amber-700`}
              >
                Suspend
              </button>
            )}
            {['PENDING', 'ACTIVE', 'SUSPENDED'].includes(row.status) && (
              <button
                disabled={action.busy}
                onClick={() =>
                  setPending({ subscription: row, kind: 'network' })
                }
                className={linkButtonClass}
              >
                {row.pppoeUsername ? 'Change PPPoE' : 'Link PPPoE'}
              </button>
            )}
            {['PENDING', 'ACTIVE', 'SUSPENDED'].includes(row.status) && (
              <>
                <button
                  disabled={action.busy}
                  onClick={() =>
                    setPending({ subscription: row, kind: 'package' })
                  }
                  className={linkButtonClass}
                >
                  Change package
                </button>
                <button
                  disabled={action.busy}
                  onClick={() =>
                    setPending({ subscription: row, kind: 'cancel' })
                  }
                  className={`${linkButtonClass} text-rose-600`}
                >
                  Cancel
                </button>
              </>
            )}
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
      {pending && (
        <form className="panel mt-6 space-y-4 p-6" onSubmit={submit}>
          <h2 className="font-bold">
            {pending.kind === 'package'
              ? 'Change package for'
              : pending.kind === 'network'
                ? 'Router account for'
                : 'Cancel service for'}{' '}
            {pending.subscription.customer.name}
          </h2>
          {pending.kind === 'package' && (
            <label className="block">
              New package
              <select
                id="subscription-package"
                name="packageId"
                required
                className={fieldClass}
              >
                {(packages.data ?? [])
                  .filter(item => item.status === 'ACTIVE')
                  .map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.speedMbps} Mbps · Rs. {item.price}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {pending.kind === 'network' && (
            <label className="block">
              PPPoE username (as on the MikroTik router; leave empty to unlink)
              <input
                id="subscription-pppoe"
                name="pppoeUsername"
                defaultValue={pending.subscription.pppoeUsername ?? ''}
                maxLength={64}
                pattern="[A-Za-z0-9._@\-]{1,64}"
                className={fieldClass}
              />
            </label>
          )}
          {pending.kind !== 'network' && (
            <label className="block">
              Reason {pending.kind === 'package' ? '(optional)' : ''}
              <input
                id="subscription-reason"
                name="reason"
                maxLength={500}
                required={pending.kind === 'cancel'}
                className={fieldClass}
              />
            </label>
          )}
          <div className="flex gap-4">
            <button disabled={action.busy} className={buttonClass}>
              {action.busy ? 'Saving…' : 'Confirm'}
            </button>
            <button
              type="button"
              onClick={() => setPending(undefined)}
              className="font-bold text-slate-500"
            >
              Back
            </button>
          </div>
        </form>
      )}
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
