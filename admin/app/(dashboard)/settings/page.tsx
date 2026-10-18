'use client';
import { useState } from 'react';
import { buttonClass } from '@/components/data-controls';
import { api } from '@/lib/api';
import { useAction } from '@/lib/use-action';
import type { BillingRun } from '@/lib/models';

// Provider credentials live in the API's deployment environment, never here.
const integrations = [
  ['MikroTik', 'MIKROTIK_HOST, MIKROTIK_USERNAME, MIKROTIK_PASSWORD'],
  [
    'Online payments',
    'PAYMENT_PROVIDER, PAYMENT_SECRET, PAYMENT_PUBLISHABLE_KEY',
  ],
  ['SMS and OTP', 'OTP_PROVIDER, SMS_PROVIDER, TWILIO_ACCOUNT_SID'],
  ['Push notifications', 'PUSH_PROVIDER, PUSH_API_KEY, ONESIGNAL_APP_ID'],
] as const;

export default function Page() {
  const action = useAction();
  const [result, setResult] = useState<BillingRun>();

  function runBilling() {
    void action.run(async () => {
      const response = await api<BillingRun>('/admin/billing/run', {
        method: 'POST',
        body: '{}',
      });
      setResult(response.data);
    });
  }

  return (
    <>
      <h1 className="text-3xl font-black">Settings</h1>
      <p className="muted mt-2">
        Billing operations and where each integration is configured.
      </p>
      <section className="panel mt-8 space-y-4 p-6">
        <h2 className="font-bold">Billing automation</h2>
        <p className="muted text-sm">
          Marks overdue invoices, issues renewal invoices and, when suspension
          is enabled on the API, suspends and restores service. Runs on a
          schedule when BILLING_AUTOMATION_ENABLED is true; run it now to apply
          changes immediately.
        </p>
        <button
          disabled={action.busy}
          onClick={runBilling}
          className={buttonClass}
        >
          {action.busy ? 'Running…' : 'Run billing now'}
        </button>
        {action.error && (
          <p role="alert" className="text-rose-400">
            {action.error}
          </p>
        )}
        {result && (
          <p role="status" className="text-sm">
            {result.skipped
              ? 'Another run is in progress. Try again in a few minutes.'
              : `${result.overdue} marked overdue, ${result.generated} invoices issued, ${result.suspended} suspended, ${result.restored} restored${
                  result.provisioningFailures
                    ? `, ${result.provisioningFailures} router updates failed`
                    : ''
                }.`}
          </p>
        )}
      </section>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {integrations.map(([name, variables]) => (
          <section className="panel p-6" key={name}>
            <h2 className="font-bold">{name}</h2>
            <p className="muted mt-2 text-sm">
              Configured on the API server through environment variables:
            </p>
            <p className="mt-2 font-mono text-xs text-[#b9cae6]">{variables}</p>
          </section>
        ))}
      </div>
    </>
  );
}
