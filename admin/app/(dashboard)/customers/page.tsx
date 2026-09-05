'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ResourcePage } from '@/components/resource-page';
import { fieldClass, Pagination, useCursor } from '@/components/data-controls';
import { useApi } from '@/lib/use-api';
import type { Customer } from '@/lib/models';
export default function Page() {
  const page = useCursor();
  const state = useApi<Customer[]>('/admin/customers' + page.query);
  const [search, setSearch] = useState('');
  const rows = (state.data ?? []).filter(row =>
    `${row.name} ${row.accountNumber} ${row.connectionId ?? ''} ${row.phone}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <>
      <ResourcePage
        title="Customers"
        description="Connection accounts and service status"
        columns={['Customer', 'Connection', 'Account', 'Phone', 'Status']}
        rows={rows.map(row => [
          <Link
            key={row.id}
            className="text-[#00c8ff]"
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
        <label className="mb-5 block">
          Search this page
          <input
            className={fieldClass}
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </label>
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
