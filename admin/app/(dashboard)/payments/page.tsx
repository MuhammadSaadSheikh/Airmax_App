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
import { api } from '@/lib/api';
import { useAction } from '@/lib/use-action';
import type { Payment } from '@/lib/models';
export default function Page() {
  const page = useCursor();
  const state = useApi<Payment[]>('/admin/payments' + page.query);
  const action = useAction();
  // Manual confirmation is for offline methods; Stripe settles via webhook.
  const [confirming, setConfirming] = useState<{
    payment: Payment;
    result: 'SUCCESS' | 'FAILED';
  }>();
  async function confirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirming) return;
    const { payment, result } = confirming;
    const detail = String(
      new FormData(event.currentTarget).get('detail') ?? '',
    ).trim();
    await action.run(
      () =>
        api(`/payments/${payment.id}/confirm`, {
          method: 'POST',
          body: JSON.stringify(
            result === 'SUCCESS'
              ? { result, providerReference: detail }
              : {
                  result,
                  providerReference: `manual-${payment.id}`,
                  failureReason: detail,
                },
          ),
        }),
      () => {
        setConfirming(undefined);
        state.reload();
      },
    );
  }

  return (
    <>
      <ResourcePage
        title="Payments"
        description="Invoices, transactions and collection status"
        columns={[
          'Invoice',
          'Customer',
          'Amount',
          'Method',
          'Status',
          'Actions',
        ]}
        rows={(state.data ?? []).map(row => [
          row.invoiceNumber,
          row.customer.name,
          `Rs. ${row.amount}`,
          row.paymentMethod,
          row.status,
          row.status === 'PENDING' && row.paymentMethod !== 'STRIPE_CARD' ? (
            <div key={row.id} className="flex gap-3">
              <button
                disabled={action.busy}
                onClick={() =>
                  setConfirming({ payment: row, result: 'SUCCESS' })
                }
                className="font-bold text-[#00c8ff] disabled:opacity-40"
              >
                Confirm received
              </button>
              <button
                disabled={action.busy}
                onClick={() =>
                  setConfirming({ payment: row, result: 'FAILED' })
                }
                className="font-bold text-rose-400 disabled:opacity-40"
              >
                Mark failed
              </button>
            </div>
          ) : (
            '—'
          ),
        ])}
        {...state}
        retry={state.reload}
      >
        <Link className="mb-5 block text-[#00c8ff]" href="/subscriptions">
          View subscriptions →
        </Link>
        {action.error && (
          <p role="alert" className="mb-5 text-rose-400">
            {action.error}
          </p>
        )}
      </ResourcePage>
      {confirming && (
        <form className="panel mt-6 space-y-4 p-6" onSubmit={confirm}>
          <h2 className="font-bold">
            {confirming.result === 'SUCCESS'
              ? `Confirm Rs. ${confirming.payment.amount} received`
              : 'Mark payment as failed'}{' '}
            for {confirming.payment.invoiceNumber}
          </h2>
          <label className="block">
            {confirming.result === 'SUCCESS'
              ? 'Bank or receipt reference'
              : 'Reason it failed'}
            <input
              id="confirm-detail"
              name="detail"
              required
              maxLength={confirming.result === 'SUCCESS' ? 255 : 500}
              className={fieldClass}
            />
          </label>
          <div className="flex gap-4">
            <button disabled={action.busy} className={buttonClass}>
              {action.busy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(undefined)}
              className="font-bold text-[#8da2c8]"
            >
              Cancel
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
