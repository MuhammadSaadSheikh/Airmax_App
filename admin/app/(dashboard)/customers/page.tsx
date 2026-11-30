'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ResourcePage } from '@/components/resource-page';
import {
  buttonClass,
  fieldClass,
  Pagination,
  useCursor,
} from '@/components/data-controls';
import { useApi } from '@/lib/use-api';
import type { Customer } from '@/lib/models';
export default function Page() {
  const page = useCursor();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  // Search runs on the server across every customer, not just this page.
  const state = useApi<Customer[]>(
    '/admin/customers' +
      page.query +
      (query ? `&search=${encodeURIComponent(query)}` : ''),
  );
  const rows = state.data ?? [];
  return (
    <>
      <ResourcePage
        title="Customers"
        description="Connection accounts and service status"
        columns={['Customer', 'Connection', 'Account', 'Phone', 'Status']}
        rows={rows.map(row => [
          <Link
            key={row.id}
            className="text-blue-600"
            href={`/customers/${row.id}`}
          >
            {row.name}
          </Link>,
          row.connectionId ?? 'Not assigned',
          row.accountNumber,
          row.phone,
          row.status,
        ])}
        {...state}
        retry={state.reload}
      >
        <form
          className="mb-5 flex gap-3"
          onSubmit={event => {
            event.preventDefault();
            page.reset();
            setQuery(search.trim());
          }}
        >
          <label className="block flex-1">
            Search name, account, connection or phone
            <input
              id="customer-search"
              className={fieldClass}
              value={search}
              maxLength={100}
              onChange={event => setSearch(event.target.value)}
            />
          </label>
          <button className={`${buttonClass} self-end`}>Search</button>
        </form>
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
