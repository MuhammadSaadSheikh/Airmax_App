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

type Pending = { subscription: Subscription; kind: 'cancel' | 'package' };

export default function Page() {
  const page = useCursor();
  const state = useApi<Subscription[]>('/admin/subscriptions' + page.query);
  const packages = useApi<Package[]>('/admin/packages?limit=100');
  const action = useAction();
  const [pending, setPending] = useState<Pending>();

  const activate = (subscription: Subscription) =>
    void action.run(
      () =>
        api(`/subscriptions/${subscription.id}/activate`, {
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
    const body =
      pending.kind === 'package'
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
        description="Activate, change or cancel customer service"
        columns={['Customer', 'Package', 'Price', 'Status', 'Ends', 'Actions']}
        rows={(state.data ?? []).map(row => [
          row.customer.name,
          row.package.name,
          `Rs. ${row.package.price}`,
          row.status,
          formatDate(row.endsAt),
          <div key={row.id} className="flex flex-wrap gap-3">
            {row.status === 'PENDING' && (
              <button
                disabled={action.busy}
                onClick={() => activate(row)}
                className={linkButtonClass}
              >
                Activate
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
