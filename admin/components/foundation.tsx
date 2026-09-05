'use client';
import { useApi } from '@/lib/use-api';
import type { Foundation as FoundationData } from '@/lib/models';
import { StatCard } from './stat-card';
export function Foundation({ reports = false }: { reports?: boolean }) {
  const state = useApi<FoundationData>('/reports/foundation');
  return (
    <>
      <header className="mb-8">
        <p className="text-sm font-bold text-[#00c8ff]">OPERATIONS</p>
        <h1 className="mt-2 text-3xl font-black">
          {reports ? 'Reports' : 'Network overview'}
        </h1>
        <p className="muted mt-2">
          Customers, billing and service health in one place.
        </p>
      </header>
      {state.error ? (
        <p role="alert">
          {state.error} <button onClick={state.reload}>Retry</button>
        </p>
      ) : state.loading || !state.data ? (
        <p role="status">Loading…</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Object.entries(state.data).map(([key, value]) => (
            <StatCard
              key={key}
              label={key}
              value={key === 'revenue' ? `Rs. ${value}` : String(value)}
            />
          ))}
        </div>
      )}
      <section className="panel mt-6 p-6">
        <h2 className="text-lg font-bold">Operational health</h2>
        <p className="muted mt-4">
          Revenue is the total of paid invoices. Complaints counts open tickets.
          Uptime, collection rate and SLA metrics are not available.
        </p>
      </section>
    </>
  );
}
