'use client';
import { use } from 'react';
import { ResourcePage } from '@/components/resource-page';
import { useApi } from '@/lib/use-api';
import type { Customer, CustomerSubscription, Invoice } from '@/lib/models';
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const customer = useApi<Customer>(`/admin/customers/${id}`);
  const subscriptions = useApi<CustomerSubscription[]>(
    `/customers/${id}/subscriptions`,
  );
  const invoices = useApi<Invoice[]>(`/customers/${id}/invoices`);
  return (
    <>
      <ResourcePage
        title={customer.data?.name ?? 'Customer detail'}
        description="Connection information"
        columns={[
          'Account',
          'Connection',
          'Phone',
          'Service address',
          'Status',
        ]}
        rows={
          customer.data
            ? [
                [
                  customer.data.accountNumber,
                  customer.data.connectionId ?? 'Not assigned',
                  customer.data.phone,
                  customer.data.serviceAddress ?? 'Not provided',
                  customer.data.status,
                ],
              ]
            : []
        }
        {...customer}
        retry={customer.reload}
      />
      <div className="mt-8">
        <ResourcePage
          title="Subscriptions"
          description="Customer subscription history"
          columns={['Package', 'Status', 'Starts', 'Ends']}
          rows={(subscriptions.data ?? []).map(row => [
            row.package.name,
            row.status,
            row.startsAt,
            row.endsAt ?? '—',
          ])}
          {...subscriptions}
          retry={subscriptions.reload}
        />
      </div>
      <div className="mt-8">
        <ResourcePage
          title="Billing"
          description="Customer invoices"
          columns={['Invoice', 'Amount', 'Status']}
          rows={(invoices.data ?? []).map(row => [
            row.number,
            `Rs. ${row.amount}`,
            row.status,
          ])}
          {...invoices}
          retry={invoices.reload}
        />
      </div>
    </>
  );
}
