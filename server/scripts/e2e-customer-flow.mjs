// Customer-side end-to-end run against a local API on localhost:4000:
// sign up, account approval, invoices, cash payment activating service,
// complaint and notifications. It creates real rows, so use a disposable
// development database. Usage: node scripts/e2e-customer-flow.mjs .env
import { readFileSync } from 'node:fs';
const env = readFileSync(process.argv[2], 'utf8');
const v = k => env.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim();
const API = 'http://localhost:4000/api/v1';
const results = [];
async function call(
  label,
  path,
  { token, method = 'GET', body, headers = {}, expect = [200, 201] } = {},
) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  const ok = expect.includes(res.status);
  results.push(
    `${ok ? 'PASS' : 'FAIL'} ${res.status} ${label}${ok ? '' : ' :: ' + JSON.stringify(json.errors ?? json).slice(0, 200)}`,
  );
  return json.data;
}
const day = n => new Date(Date.now() + n * 864e5).toISOString();
const id = Date.now().toString().slice(-7);
const phone = `+92301${id}`;
const password = `Cust-${id}-Pass!`;

const admin = (
  await call('admin login', '/auth/login', {
    method: 'POST',
    body: {
      identifier: v('ADMIN_BOOTSTRAP_PHONE'),
      password: v('ADMIN_BOOTSTRAP_PASSWORD'),
    },
  })
).accessToken;
const reg = await call('customer sign up', '/auth/register', {
  method: 'POST',
  body: { name: `Signup ${id}`, phone, password },
});
await call('login blocked while PENDING', '/auth/login', {
  method: 'POST',
  body: { identifier: phone, password },
  expect: [401, 403],
});
await call('admin activates account', `/users/${reg.user.id}/status`, {
  token: admin,
  method: 'PATCH',
  body: { status: 'ACTIVE' },
});
const customer = await call('admin creates profile', '/customers', {
  token: admin,
  method: 'POST',
  body: {
    userId: reg.user.id,
    accountNumber: `AMX-S${id}`,
    name: `Signup ${id}`,
    serviceAddress: 'Gulshan Block 6',
  },
});
const pkg = (
  await call('admin lists packages', '/admin/packages?limit=100', {
    token: admin,
  })
).find(p => p.status === 'ACTIVE');
const sub = await call('admin assigns package', '/subscriptions', {
  token: admin,
  method: 'POST',
  body: { customerId: customer.id, packageId: pkg.id },
});
const inv = await call('admin generates invoice', '/invoices', {
  token: admin,
  method: 'POST',
  body: {
    invoiceNumber: `INV-S${id}`,
    customerId: customer.id,
    subscriptionId: sub.id,
    amount: Number(pkg.price),
    billingStart: day(0),
    billingEnd: day(30),
    dueDate: day(7),
  },
});
await call('admin issues invoice', `/invoices/${inv.id}/status`, {
  token: admin,
  method: 'PATCH',
  body: { status: 'PENDING' },
});

const cust = (
  await call('customer login', '/auth/login', {
    method: 'POST',
    body: { identifier: phone, password },
  })
).accessToken;
const me = await call('customer profile', '/customers/me', { token: cust });
const invoices = await call(
  'customer invoices',
  `/customers/${me.id}/invoices`,
  { token: cust },
);
results.push(
  `${invoices?.some(i => i.id === inv.id) ? 'PASS' : 'FAIL'} ---  invoice visible to customer`,
);
const subs = await call(
  'customer subscriptions',
  `/customers/${me.id}/subscriptions`,
  { token: cust },
);
results.push(
  `${subs?.[0]?.status === 'PENDING' ? 'PASS' : 'FAIL'} ---  subscription pending until paid (${subs?.[0]?.status})`,
);
await call('customer packages', '/packages', { token: cust });
await call('other customer data is blocked', `/admin/customers?limit=1`, {
  token: cust,
  expect: [403],
});
await call('card payment (Stripe disabled locally)', '/payments/initiate', {
  token: cust,
  method: 'POST',
  headers: { 'Idempotency-Key': `e2e-${id}` },
  body: { invoiceId: inv.id, paymentMethod: 'CARD' },
  expect: [200, 201, 400, 409, 503],
});
await call('admin records cash payment', '/payments', {
  token: admin,
  method: 'POST',
  headers: { 'Idempotency-Key': `cash-${id}` },
  body: {
    invoiceId: inv.id,
    amount: Number(pkg.price),
    paymentMethod: 'CASH',
    status: 'SUCCESS',
  },
});
const after = await call(
  'customer subscriptions after payment',
  `/customers/${me.id}/subscriptions`,
  { token: cust },
);
results.push(
  `${after?.[0]?.status === 'ACTIVE' ? 'PASS' : 'FAIL'} ---  subscription active after payment (${after?.[0]?.status})`,
);
const complaint = await call('customer files complaint', '/complaints', {
  token: cust,
  method: 'POST',
  body: {
    category: 'CONNECTIVITY',
    title: 'No internet',
    description: 'Router lights are red since morning.',
    priority: 'MEDIUM',
  },
});
const mine = await call('customer complaint list', '/complaints/my', {
  token: cust,
});
results.push(
  `${mine?.some(c => c.id === complaint?.id) ? 'PASS' : 'FAIL'} ---  complaint visible to customer`,
);
const notes = await call('customer notifications', '/notifications', {
  token: cust,
});
results.push(
  `INFO ---  notifications: ${(notes ?? []).map(n => n.title).join(' | ')}`,
);
console.log(results.join('\n'));
