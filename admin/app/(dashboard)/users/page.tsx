'use client';
import { useState } from 'react';
import { ResourcePage } from '@/components/resource-page';
import { buttonClass, fieldClass } from '@/components/data-controls';
import { api } from '@/lib/api';
import { useAction } from '@/lib/use-action';
import { useApi } from '@/lib/use-api';
import type { User } from '@/lib/models';

const NEXT_ACTIONS: Record<string, [string, string][]> = {
  PENDING: [['ACTIVE', 'Activate']],
  ACTIVE: [['SUSPENDED', 'Suspend']],
  SUSPENDED: [['ACTIVE', 'Reactivate']],
  DISABLED: [['ACTIVE', 'Reactivate']],
};

export default function Page() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const state = useApi<User[]>(
    `/users${query ? `?search=${encodeURIComponent(query)}` : ''}`,
  );
  const action = useAction();
  const [profileFor, setProfileFor] = useState<User>();

  function changeStatus(user: User, status: string) {
    void action.run(
      () =>
        api(`/users/${user.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }),
      state.reload,
    );
  }

  async function createProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profileFor) return;
    const form = new FormData(event.currentTarget);
    const optional = (key: string) => {
      const value = String(form.get(key) ?? '').trim();
      return value ? value : undefined;
    };
    await action.run(
      () =>
        api('/customers', {
          method: 'POST',
          body: JSON.stringify({
            userId: profileFor.id,
            accountNumber: String(form.get('accountNumber')).trim(),
            name: String(form.get('name')).trim(),
            serviceAddress: optional('serviceAddress'),
            billingAddress: optional('billingAddress'),
            connectionId: optional('connectionId'),
          }),
        }),
      () => setProfileFor(undefined),
    );
  }

  return (
    <>
      <ResourcePage
        title="Accounts"
        description="Approve new registrations and manage sign-in access"
        columns={['Name', 'Phone', 'Role', 'Status', 'Actions']}
        rows={(state.data ?? []).map(user => [
          user.name,
          user.phone,
          user.role,
          user.status,
          <div key={user.id} className="flex flex-wrap gap-3">
            {(NEXT_ACTIONS[user.status] ?? []).map(([status, label]) => (
              <button
                key={status}
                disabled={action.busy}
                onClick={() => changeStatus(user, status)}
                className="font-bold text-[#00c8ff] disabled:opacity-40"
              >
                {label}
              </button>
            ))}
            {user.role === 'CUSTOMER' && (
              <button
                disabled={action.busy}
                onClick={() => setProfileFor(user)}
                className="font-bold text-[#00c8ff] disabled:opacity-40"
              >
                Create customer profile
              </button>
            )}
          </div>,
        ])}
        {...state}
        retry={state.reload}
      >
        <form
          className="mb-5 flex gap-3"
          onSubmit={event => {
            event.preventDefault();
            setQuery(search.trim());
          }}
        >
          <label className="block flex-1">
            Search by name, phone or email
            <input
              id="user-search"
              className={fieldClass}
              value={search}
              maxLength={100}
              onChange={event => setSearch(event.target.value)}
            />
          </label>
          <button className={`${buttonClass} self-end`}>Search</button>
        </form>
        {action.error && (
          <p role="alert" className="mb-5 text-rose-400">
            {action.error}
          </p>
        )}
      </ResourcePage>
      {profileFor && (
        <form className="panel mt-6 space-y-4 p-6" onSubmit={createProfile}>
          <h2 className="font-bold">Customer profile for {profileFor.name}</h2>
          <label className="block">
            Account number
            <input
              id="profile-account"
              name="accountNumber"
              required
              maxLength={64}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Customer name
            <input
              id="profile-name"
              name="name"
              required
              minLength={2}
              maxLength={100}
              defaultValue={profileFor.name}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Service address
            <input
              id="profile-service-address"
              name="serviceAddress"
              maxLength={500}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Billing address
            <input
              id="profile-billing-address"
              name="billingAddress"
              maxLength={500}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Connection ID
            <input
              id="profile-connection"
              name="connectionId"
              maxLength={64}
              className={fieldClass}
            />
          </label>
          <div className="flex gap-4">
            <button disabled={action.busy} className={buttonClass}>
              {action.busy ? 'Saving…' : 'Create profile'}
            </button>
            <button
              type="button"
              onClick={() => setProfileFor(undefined)}
              className="font-bold text-[#8da2c8]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </>
  );
}
