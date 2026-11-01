'use client';
import { use, useState } from 'react';
import { ResourcePage } from '@/components/resource-page';
import { buttonClass, fieldClass } from '@/components/data-controls';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { newIdempotencyKey, useAction } from '@/lib/use-action';
import { useApi } from '@/lib/use-api';
import type {
  Customer,
  CustomerSubscription,
  Invoice,
  Package,
} from '@/lib/models';

const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'JAZZCASH', 'EASYPAISA'];
const dayToIso = (value: FormDataEntryValue | null) =>
  new Date(`${String(value)}T00:00:00.000Z`).toISOString();

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const customer = useApi<Customer>(`/admin/customers/${id}`);
  const subscriptions = useApi<CustomerSubscription[]>(
    `/customers/${id}/subscriptions`,
  );
  const invoices = useApi<Invoice[]>(`/customers/${id}/invoices`);
  const packages = useApi<Package[]>('/admin/packages?limit=100');

  // A new subscription starts PENDING and activates on first payment (or
  // when an administrator activates it on the Subscriptions page).
  async function assignPackage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await action.run(
      () =>
        api('/subscriptions', {
          method: 'POST',
          body: JSON.stringify({
            customerId: id,
            packageId: form.get('packageId'),
            startsAt: dayToIso(form.get('startsAt')),
          }),
        }),
      subscriptions.reload,
    );
  }
  const action = useAction();
  const [paying, setPaying] = useState<Invoice>();
  // One key per payment form, so a retried submit cannot record twice.
  const [paymentKey, setPaymentKey] = useState('');

  const changeStatus = (status: string) =>
    void action.run(
      () =>
        api(`/customers/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }),
      customer.reload,
    );

  const invoiceAction = (invoice: Invoice, path: string, body: object) =>
    void action.run(
      () =>
        api(`/invoices/${invoice.id}/${path}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
      invoices.reload,
    );

  async function issueInvoice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    await action.run(
      () =>
        api('/invoices', {
          method: 'POST',
          body: JSON.stringify({
            invoiceNumber: String(form.get('invoiceNumber')).trim(),
            customerId: id,
            subscriptionId: form.get('subscriptionId'),
            amount: Number(form.get('amount')),
            billingStart: dayToIso(form.get('billingStart')),
            billingEnd: dayToIso(form.get('billingEnd')),
            dueDate: dayToIso(form.get('dueDate')),
          }),
        }),
      () => {
        formElement.reset();
        invoices.reload();
      },
    );
  }

  async function recordPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paying) return;
    const form = new FormData(event.currentTarget);
    const reference = String(form.get('externalReference') ?? '').trim();
    await action.run(
      () =>
        api('/payments', {
          method: 'POST',
          headers: { 'Idempotency-Key': paymentKey },
          body: JSON.stringify({
            invoiceId: paying.id,
            amount: Number(paying.amount),
            paymentMethod: form.get('paymentMethod'),
            status: 'SUCCESS',
            ...(reference ? { externalReference: reference } : {}),
          }),
        }),
      () => {
        setPaying(undefined);
        invoices.reload();
      },
    );
  }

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
                  <select
                    key="status"
                    id="customer-status"
                    aria-label="Customer status"
                    value={customer.data.status}
                    disabled={action.busy}
                    onChange={event => changeStatus(event.target.value)}
                    className="rounded-lg border border-slate-200 bg-white p-2"
                  >
                    {['ACTIVE', 'SUSPENDED', 'INACTIVE'].map(status => (
                      <option key={status}>{status}</option>
                    ))}
                  </select>,
                ],
              ]
            : []
        }
        {...customer}
        retry={customer.reload}
      />
      {action.error && (
        <p role="alert" className="panel mt-6 p-5 text-rose-600">
          {action.error}
        </p>
      )}
      <div className="mt-8">
        <ResourcePage
          title="Subscriptions"
          description="Customer subscription history"
          columns={['Package', 'Status', 'Starts', 'Ends']}
          rows={(subscriptions.data ?? []).map(row => [
            row.package.name,
            row.status,
            formatDate(row.startsAt),
            formatDate(row.endsAt),
          ])}
          {...subscriptions}
          retry={subscriptions.reload}
        />
      </div>
      <div className="mt-8">
        <ResourcePage
          title="Billing"
          description="Generated invoices must be issued before the customer can pay them"
          columns={['Invoice', 'Amount', 'Due', 'Status', 'Actions']}
          rows={(invoices.data ?? []).map(row => [
            row.invoiceNumber,
            `Rs. ${row.amount}`,
            formatDate(row.dueDate),
            row.status,
            <div key={row.id} className="flex flex-wrap gap-3">
              {row.status === 'GENERATED' && (
                <button
                  disabled={action.busy}
                  onClick={() =>
                    invoiceAction(row, 'status', { status: 'PENDING' })
                  }
                  className="font-bold text-blue-600 disabled:opacity-40"
                >
                  Issue
                </button>
              )}
              {(row.status === 'PENDING' || row.status === 'OVERDUE') && (
                <button
                  disabled={action.busy}
                  onClick={() => {
                    setPaymentKey(newIdempotencyKey());
                    setPaying(row);
                  }}
                  className="font-bold text-blue-600 disabled:opacity-40"
                >
                  Record payment
                </button>
              )}
              {['GENERATED', 'PENDING', 'OVERDUE'].includes(row.status) && (
                <button
                  disabled={action.busy}
                  onClick={() => invoiceAction(row, 'cancel', {})}
                  className="font-bold text-rose-600 disabled:opacity-40"
                >
                  Cancel
                </button>
              )}
            </div>,
          ])}
          {...invoices}
          retry={invoices.reload}
        />
      </div>
      {paying && (
        <form className="panel mt-6 space-y-4 p-6" onSubmit={recordPayment}>
          <h2 className="font-bold">
            Record Rs. {paying.amount} for {paying.invoiceNumber}
          </h2>
          <label className="block">
            Method
            <select
              id="payment-method"
              name="paymentMethod"
              className={fieldClass}
            >
              {PAYMENT_METHODS.map(method => (
                <option key={method}>{method}</option>
              ))}
            </select>
          </label>
          <label className="block">
            Receipt or transaction reference (optional)
            <input
              id="payment-reference"
              name="externalReference"
              maxLength={255}
              className={fieldClass}
            />
          </label>
          <div className="flex gap-4">
            <button disabled={action.busy} className={buttonClass}>
              {action.busy ? 'Recording…' : 'Record payment'}
            </button>
            <button
              type="button"
              onClick={() => setPaying(undefined)}
              className="font-bold text-slate-500"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {!(subscriptions.data ?? []).some(row =>
        ['PENDING', 'ACTIVE', 'SUSPENDED'].includes(row.status),
      ) && (
        <form className="panel mt-6 space-y-4 p-6" onSubmit={assignPackage}>
          <h2 className="font-bold">Assign package</h2>
          <label className="block">
            Package
            <select
              id="assign-package"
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
          <label className="block">
            Service start date
            <input
              id="assign-start"
              name="startsAt"
              type="date"
              required
              className={fieldClass}
            />
          </label>
          <button disabled={action.busy} className={buttonClass}>
            {action.busy ? 'Assigning…' : 'Assign package'}
          </button>
        </form>
      )}
      {(subscriptions.data ?? []).length > 0 && (
        <form className="panel mt-6 space-y-4 p-6" onSubmit={issueInvoice}>
          <h2 className="font-bold">Generate invoice</h2>
          <label className="block">
            Subscription
            <select
              id="invoice-subscription"
              name="subscriptionId"
              required
              className={fieldClass}
            >
              {(subscriptions.data ?? []).map(row => (
                <option key={row.id} value={row.id}>
                  {row.package.name} ({row.status})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Invoice number
            <input
              id="invoice-number"
              name="invoiceNumber"
              required
              maxLength={64}
              className={fieldClass}
            />
          </label>
          <label className="block">
            Amount (Rs.)
            <input
              id="invoice-amount"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              required
              className={fieldClass}
            />
          </label>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ['billingStart', 'Period start'],
              ['billingEnd', 'Period end'],
              ['dueDate', 'Due date'],
            ].map(([name, label]) => (
              <label className="block" key={name}>
                {label}
                <input
                  id={`invoice-${name}`}
                  name={name}
                  type="date"
                  required
                  className={fieldClass}
                />
              </label>
            ))}
          </div>
          <button disabled={action.busy} className={buttonClass}>
            {action.busy ? 'Generating…' : 'Generate invoice'}
          </button>
        </form>
      )}
    </>
  );
}
