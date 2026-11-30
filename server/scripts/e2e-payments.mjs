// Card payment and OTP end-to-end run against a local API, with an
// in-process stand-in for the Stripe API so no Stripe account is needed.
// The real Stripe SDK talks to it, and webhooks carry real signatures.
//
// The API must run with (in .env):
//   OTP_PROVIDER=console
//   PAYMENT_PROVIDER=stripe  PAYMENT_CURRENCY=pkr
//   PAYMENT_SECRET=sk_test_local  PAYMENT_PUBLISHABLE_KEY=pk_test_local
//   PAYMENT_WEBHOOK_SECRET=whsec_local  PAYMENT_API_BASE_URL=http://localhost:12111
//
// Usage (from server/): node scripts/e2e-payments.mjs .env <api log file>
// It writes real rows, so use a disposable development database.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Stripe = require('stripe');
const { PrismaClient } = require('@prisma/client');

const [envFile, apiLog] = process.argv.slice(2);
const env = readFileSync(envFile, 'utf8');
const v = key => env.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1].trim() ?? '';
const API = 'http://localhost:4000/api/v1';
const results = [];
const check = (ok, label) => results.push(`${ok ? 'PASS' : 'FAIL'} ${label}`);

// ---- Stripe stand-in -------------------------------------------------------
const intents = new Map();
let serial = 0;
const stripeServer = createServer((req, res) => {
  let raw = '';
  req.on('data', chunk => (raw += chunk));
  req.on('end', () => {
    const form = new URLSearchParams(raw);
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const [, , resource, id, action] = req.url.split('?')[0].split('/');
    if (req.method === 'POST' && resource === 'payment_intents' && !id) {
      const key = req.headers['idempotency-key'];
      const prior = [...intents.values()].find(item => item.key === key);
      if (prior) return send(200, prior.intent);
      const intentId = `pi_local${++serial}${Date.now()}`;
      const intent = {
        id: intentId,
        object: 'payment_intent',
        amount: Number(form.get('amount')),
        currency: form.get('currency'),
        status: 'requires_payment_method',
        client_secret: `${intentId}_secret_local`,
        metadata: { airmaxPaymentId: form.get('metadata[airmaxPaymentId]') },
      };
      intents.set(intentId, { key, intent });
      return send(200, intent);
    }
    const entry = intents.get(id);
    if (resource === 'payment_intents' && entry && req.method === 'GET')
      return send(200, entry.intent);
    if (resource === 'payment_intents' && entry && action === 'cancel') {
      if (['processing', 'succeeded', 'canceled'].includes(entry.intent.status))
        return send(400, {
          error: {
            type: 'invalid_request_error',
            message: `Cannot cancel a ${entry.intent.status} PaymentIntent`,
          },
        });
      entry.intent.status = 'canceled';
      return send(200, entry.intent);
    }
    if (req.method === 'POST' && resource === 'refunds') {
      const target = intents.get(form.get('payment_intent'));
      if (!target || target.intent.status !== 'succeeded')
        return send(400, { error: { type: 'invalid_request_error' } });
      target.refunded = true;
      return send(200, { id: `re_local${++serial}`, object: 'refund' });
    }
    send(404, { error: { type: 'invalid_request_error', message: 'Unknown' } });
  });
});
await new Promise(resolve => stripeServer.listen(12111, resolve));

// ---- API helpers -----------------------------------------------------------
async function call(
  path,
  { token, method = 'GET', body, raw, headers = {} } = {},
) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const json = await res.json().catch(() => ({}));
  return {
    status: res.status,
    data: json.data,
    error: json.errors?.[0]?.message,
  };
}
const must = async (label, promise) => {
  const result = await promise;
  if (result.status >= 400)
    throw new Error(`${label}: ${result.status} ${result.error}`);
  return result.data;
};
let eventSerial = 0;
async function webhook(type, object) {
  const payload = JSON.stringify({
    id: `evt_local${++eventSerial}${Date.now()}`,
    object: 'event',
    type,
    data: { object },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload,
    secret: v('PAYMENT_WEBHOOK_SECRET'),
  });
  return call('/integrations/webhooks/stripe', {
    method: 'POST',
    raw: payload,
    headers: { 'stripe-signature': signature },
  });
}
const day = n => new Date(Date.now() + n * 864e5).toISOString();
const suffix = Date.now().toString().slice(-7);

const admin = (
  await must(
    'admin login',
    call('/auth/login', {
      method: 'POST',
      body: {
        identifier: v('ADMIN_BOOTSTRAP_PHONE'),
        password: v('ADMIN_BOOTSTRAP_PASSWORD'),
      },
    }),
  )
).accessToken;

// ---- 1. OTP login ----------------------------------------------------------
const phone = `+92302${suffix}`;
const customer = await must(
  'onboard',
  call('/admin/customers', {
    token: admin,
    method: 'POST',
    body: { name: `Card ${suffix}`, phone },
  }),
);
const { challengeId } = await must(
  'otp request',
  call('/auth/otp', {
    method: 'POST',
    body: { phone },
  }),
);
await new Promise(resolve => setTimeout(resolve, 300));
const code = readFileSync(apiLog, 'utf8').match(
  new RegExp(`OTP for \\${phone}: (\\d{6})`),
)?.[1];
check(Boolean(code), 'OTP code delivered to the development log');
const wrong = await call('/auth/otp/verify', {
  method: 'POST',
  body: { phone, challengeId, code: code === '000000' ? '111111' : '000000' },
});
check(wrong.status === 401, `wrong OTP is rejected (${wrong.status})`);
const session = await must(
  'otp verify',
  call('/auth/otp/verify', {
    method: 'POST',
    body: { phone, challengeId, code },
  }),
);
const cust = session.accessToken;
check(Boolean(cust), 'customer signs in with the OTP');

const pkg = (
  await must('packages', call('/admin/packages?limit=100', { token: admin }))
).find(item => item.status === 'ACTIVE');
const subscription = await must(
  'subscribe',
  call('/subscriptions', {
    token: admin,
    method: 'POST',
    body: { customerId: customer.id, packageId: pkg.id },
  }),
);
let invoiceSerial = 0;
async function newInvoice() {
  const invoice = await must(
    'invoice',
    call('/invoices', {
      token: admin,
      method: 'POST',
      body: {
        invoiceNumber: `INV-C${suffix}-${++invoiceSerial}`,
        customerId: customer.id,
        subscriptionId: subscription.id,
        amount: Number(pkg.price),
        billingStart: day(0),
        billingEnd: day(30),
        dueDate: day(7),
      },
    }),
  );
  await must(
    'issue',
    call(`/invoices/${invoice.id}/status`, {
      token: admin,
      method: 'PATCH',
      body: { status: 'PENDING' },
    }),
  );
  return invoice.id;
}
const checkout = invoiceId =>
  must(
    'checkout',
    call(`/checkout/invoices/${invoiceId}`, { token: cust, method: 'POST' }),
  );
const invoiceStatus = async id =>
  (await must('invoice', call(`/invoices/${id}`, { token: admin }))).status;
const payments = async id =>
  must('payments', call(`/invoices/${id}/payments`, { token: admin }));
const intentOf = clientSecret =>
  intents.get(clientSecret.split('_secret_')[0]).intent;
const officeCash = (invoiceId, key) =>
  call('/payments', {
    token: admin,
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: {
      invoiceId,
      amount: Number(pkg.price),
      paymentMethod: 'CASH',
      status: 'SUCCESS',
    },
  });

// ---- 2. Card payment settles the invoice and starts service ----------------
const paid = await newInvoice();
const config = await must('config', call('/checkout/config', { token: cust }));
check(config.enabled === true, 'checkout is enabled for the customer');
const first = await checkout(paid);
const intent = intentOf(first.clientSecret);
check(
  intent.amount === Math.round(Number(pkg.price) * 100),
  'intent amount is the invoice in minor units',
);
const resumed = await checkout(paid);
check(
  resumed.paymentId === first.paymentId,
  'reopening checkout resumes the same payment',
);
intent.status = 'succeeded';
const delivered = await webhook('payment_intent.succeeded', intent);
check(
  delivered.data?.outcome === 'applied',
  `webhook applies the card payment (${delivered.data?.outcome})`,
);
check(
  (await invoiceStatus(paid)) === 'PAID',
  'invoice is PAID after the card payment',
);
const subs = await must(
  'subs',
  call(`/customers/${customer.id}/subscriptions`, { token: cust }),
);
check(
  subs[0].status === 'ACTIVE',
  'subscription is ACTIVE after the card payment',
);
const replay = await webhook('payment_intent.succeeded', intent);
check(
  replay.data?.outcome === 'ignored',
  `a repeated success event changes nothing (${replay.data?.outcome})`,
);
const forged = await call('/integrations/webhooks/stripe', {
  method: 'POST',
  raw: JSON.stringify({ id: 'evt_forged', type: 'payment_intent.succeeded' }),
  headers: { 'stripe-signature': 't=1,v1=forged' },
});
check(
  forged.status === 400,
  `an unsigned webhook is rejected (${forged.status})`,
);

// ---- 3. Office cash closes an open card checkout --------------------------
const open = await newInvoice();
const openCheckout = await checkout(open);
const cash = await officeCash(open, `cash-${suffix}-1`);
check(
  cash.status === 201,
  `office cash is accepted while the card form is open (${cash.status})`,
);
check(
  intentOf(openCheckout.clientSecret).status === 'canceled',
  'the open card intent is cancelled at Stripe',
);
const openPayments = await payments(open);
check(
  openPayments.find(item => item.id === openCheckout.paymentId)?.status ===
    'FAILED',
  'the abandoned card payment is closed as FAILED',
);
check((await invoiceStatus(open)) === 'PAID', 'invoice is PAID once, by cash');

// ---- 4. A card payment in flight blocks office cash -----------------------
const flight = await newInvoice();
const flightCheckout = await checkout(flight);
const flightIntent = intentOf(flightCheckout.clientSecret);
flightIntent.status = 'processing';
const blocked = await officeCash(flight, `cash-${suffix}-2`);
check(
  blocked.status === 409,
  `office cash is refused while the card is processing (${blocked.status})`,
);
flightIntent.status = 'succeeded';
const justPaid = await officeCash(flight, `cash-${suffix}-3`);
check(
  justPaid.status === 409 && /paid by card/.test(justPaid.error ?? ''),
  `office cash is refused once the card succeeded (${justPaid.status})`,
);
await webhook('payment_intent.succeeded', flightIntent);
check(
  (await invoiceStatus(flight)) === 'PAID',
  'the card payment then settles the invoice',
);
check(
  (await payments(flight)).filter(item => item.status === 'SUCCESS').length ===
    1,
  'exactly one successful payment on that invoice',
);

// ---- 5. Cancelling an invoice closes its open checkout --------------------
const dropped = await newInvoice();
const droppedCheckout = await checkout(dropped);
await must(
  'cancel',
  call(`/invoices/${dropped}/cancel`, {
    token: admin,
    method: 'PATCH',
    body: {},
  }),
);
check(
  intentOf(droppedCheckout.clientSecret).status === 'canceled',
  'cancelling the invoice cancels the card intent',
);
await webhook(
  'payment_intent.canceled',
  intentOf(droppedCheckout.clientSecret),
);

// ---- 6. A charge that slips through a race is kept and flagged for refund -
const raced = await newInvoice();
const racedCheckout = await checkout(raced);
const prisma = new PrismaClient({
  datasources: { db: { url: v('DATABASE_URL') } },
});
// Simulates the invoice being settled in the instant between checks.
await prisma.invoice.update({
  where: { id: raced },
  data: { status: 'CANCELLED', cancelledAt: new Date() },
});
const racedIntent = intentOf(racedCheckout.clientSecret);
racedIntent.status = 'succeeded';
const late = await webhook('payment_intent.succeeded', racedIntent);
check(
  late.status === 201 || late.status === 200,
  `the late charge is acknowledged, not retried forever (${late.status})`,
);
check(
  late.data?.outcome === 'duplicate_payment',
  `it is recorded as a duplicate payment (${late.data?.outcome})`,
);
const flagged = (
  await must(
    'admin payments',
    call('/admin/payments?limit=100', { token: admin }),
  )
).find(item => item.id === racedCheckout.paymentId);
check(
  flagged?.status === 'SUCCESS' && flagged.needsRefund === true,
  'admin sees it as paid twice, refund needed',
);
const notices = await must('notices', call('/notifications', { token: cust }));
check(
  notices.some(item => item.title === 'Extra payment received'),
  'customer is told the extra payment will be refunded',
);
await must(
  'refund',
  call(`/integrations/payments/${racedCheckout.paymentId}/refund`, {
    token: admin,
    method: 'POST',
  }),
);
check(
  intents.get(racedIntent.id).refunded === true,
  'refund is issued at Stripe',
);
await webhook('charge.refunded', {
  id: `ch_local${suffix}`,
  object: 'charge',
  refunded: true,
  amount: racedIntent.amount,
  amount_refunded: racedIntent.amount,
  currency: racedIntent.currency,
  payment_intent: racedIntent.id,
  metadata: racedIntent.metadata,
});
const refunded = (await payments(raced)).find(
  item => item.id === racedCheckout.paymentId,
);
check(refunded?.status === 'REFUNDED', 'the duplicate payment ends REFUNDED');
check(
  (await invoiceStatus(raced)) === 'CANCELLED',
  'the invoice is not reopened by that refund',
);

await prisma.$disconnect();
stripeServer.close();
console.log(results.join('\n'));
console.log(
  `\n${results.filter(line => line.startsWith('FAIL')).length} failed of ${results.length}`,
);
