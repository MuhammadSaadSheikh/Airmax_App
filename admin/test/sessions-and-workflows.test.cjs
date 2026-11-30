const { jar } = require('./register.cjs');
const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
const {
  RedisSessionStore,
  createSessionStore,
} = require('../lib/session-store.ts');
const {
  allowedQueryKeys,
  allowedRoute,
  forwardedHeaders,
} = require('../lib/route-security.ts');
const routes = require('../app/api/backend/[...path]/route.ts');
const { POST } = require('../app/api/session/route.ts');
const { SESSION_COOKIE } = require('../lib/session.ts');

const id = '00000000-0000-4000-8000-000000000001';

function fakeRedis() {
  const values = new Map();
  return {
    values,
    get: async key => values.get(key) ?? null,
    set: async (key, value, _px, _ttl, nx) => {
      if (nx === 'NX' && values.has(key)) return null;
      values.set(key, value);
      return 'OK';
    },
    del: async key => values.delete(key),
    eval: async (_script, _count, key, token) =>
      values.get(key) === token ? Number(values.delete(key)) : 0,
  };
}

const session = {
  accessToken: 'access-secret',
  refreshToken: 'refresh-secret',
  user: { id: 'admin', name: 'Operator', role: 'ADMIN', status: 'ACTIVE' },
  expiresAt: Date.now() + 60_000,
  verifiedAt: Date.now(),
};

test('Redis sessions are encrypted at rest and keyed by a hash of the id', async () => {
  const redis = fakeRedis();
  const store = new RedisSessionStore(redis, 's'.repeat(32));
  await store.set('session-id', session);
  const [[key, stored]] = [...redis.values];
  assert.ok(!key.includes('session-id'));
  assert.ok(!stored.includes('refresh-secret'));
  assert.deepEqual(await store.get('session-id'), session);
  // A different secret cannot read the session.
  assert.equal(
    await new RedisSessionStore(redis, 't'.repeat(32)).get('session-id'),
    undefined,
  );
  await store.delete('session-id');
  assert.equal(await store.get('session-id'), undefined);
});

test('the refresh lock admits one holder at a time', async () => {
  const store = new RedisSessionStore(fakeRedis(), 's'.repeat(32));
  const release = await store.lock('session-id', 1_000);
  assert.ok(release);
  assert.equal(await store.lock('session-id', 1_000), null);
  await release();
  assert.ok(await store.lock('session-id', 1_000));
});

test('production requires an encrypted, TLS Redis session store', () => {
  assert.throws(
    () => createSessionStore({ NODE_ENV: 'production' }),
    /ADMIN_SESSION_REDIS_URL/,
  );
  assert.throws(
    () =>
      createSessionStore({
        NODE_ENV: 'production',
        ADMIN_SESSION_REDIS_URL: 'rediss://cache.example:6380',
        ADMIN_SESSION_SECRET: 'short',
      }),
    /ADMIN_SESSION_SECRET/,
  );
  assert.throws(
    () =>
      createSessionStore({
        NODE_ENV: 'production',
        ADMIN_SESSION_REDIS_URL: 'redis://cache.example:6379',
        ADMIN_SESSION_SECRET: 's'.repeat(32),
      }),
    /rediss:\/\//,
  );
});

test('the proxy allows the new admin workflows and nothing broader', () => {
  for (const [method, path] of [
    ['GET', '/users'],
    ['GET', '/technicians'],
    ['PATCH', `/users/${id}/status`],
    ['PATCH', `/customers/${id}/status`],
    ['POST', '/customers'],
    ['POST', '/invoices'],
    ['PATCH', `/invoices/${id}/status`],
    ['PATCH', `/invoices/${id}/cancel`],
    ['POST', '/payments'],
    ['POST', `/payments/${id}/confirm`],
    ['POST', `/complaints/${id}/assign-technician`],
    ['POST', '/admin/billing/run'],
    ['GET', '/technicians/service-areas'],
    ['POST', '/technicians'],
    ['PATCH', `/technicians/${id}`],
    ['PATCH', `/technicians/${id}/status`],
    ['PATCH', `/packages/${id}/deactivate`],
    ['PATCH', `/subscriptions/${id}/activate`],
    ['PATCH', `/subscriptions/${id}/cancel`],
    ['PATCH', `/subscriptions/${id}/package`],
    ['PATCH', `/payments/${id}/refund`],
    ['POST', `/integrations/payments/${id}/refund`],
    ['GET', '/technicians/work-orders'],
    ['POST', '/technicians/service-areas'],
    ['PATCH', `/technicians/service-areas/${id}`],
    ['PATCH', `/work-orders/${id}/complete`],
  ])
    assert.equal(allowedRoute(method, path), true, `${method} ${path}`);
  for (const [method, path] of [
    ['POST', `/integrations/payments/${id}/create`],
    ['DELETE', `/technicians/${id}`],
    ['POST', '/auth/register'],
    ['GET', `/users/${id}/status`],
    ['DELETE', `/users/${id}`],
    ['POST', '/admin/audit'],
  ])
    assert.equal(allowedRoute(method, path), false, `${method} ${path}`);
  assert.deepEqual(allowedQueryKeys('GET', '/users'), ['search']);
  assert.deepEqual(allowedQueryKeys('GET', '/admin/customers'), [
    'cursor',
    'limit',
    'search',
  ]);
  assert.deepEqual(allowedQueryKeys('GET', '/admin/payments'), [
    'cursor',
    'limit',
  ]);
});

test('only a well-formed Idempotency-Key header is forwarded', () => {
  const request = headers =>
    new Request('https://admin.example/api/backend/payments', { headers });
  assert.deepEqual(forwardedHeaders(request({})), {});
  assert.deepEqual(
    forwardedHeaders(request({ 'Idempotency-Key': 'admin-1234abcd' })),
    { 'Idempotency-Key': 'admin-1234abcd' },
  );
  assert.throws(
    () => forwardedHeaders(request({ 'Idempotency-Key': 'bad key!' })),
    { status: 400 },
  );
});

const originalFetch = global.fetch;
let calls;
beforeEach(() => {
  process.env.AIRMAX_API_URL = 'https://api.example/api/v1';
  jar.clear();
  calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith('/auth/login'))
      return Response.json({
        data: session,
        meta: { requestId: 'r' },
        errors: [],
      });
    return Response.json({ data: { id: 'payment' }, meta: {}, errors: [] });
  };
});
afterEach(() => {
  global.fetch = originalFetch;
});

test('recording a payment forwards the idempotency key; auth cannot be overridden', async () => {
  await POST(
    new Request('https://admin.example/api/session', {
      method: 'POST',
      headers: { origin: 'https://admin.example' },
      body: JSON.stringify({ identifier: 'admin', password: 'password' }),
    }),
  );
  assert.ok(jar.get(SESSION_COOKIE));
  const response = await routes.POST(
    new Request('https://admin.example/api/backend/payments', {
      method: 'POST',
      headers: {
        origin: 'https://admin.example',
        'Idempotency-Key': 'admin-key-0001',
        Authorization: 'Bearer forged',
      },
      body: JSON.stringify({ invoiceId: id, amount: 2500 }),
    }),
    { params: Promise.resolve({ path: ['payments'] }) },
  );
  assert.equal(response.status, 200);
  const sent = calls.find(call => call.url.endsWith('/payments')).init.headers;
  assert.equal(sent['Idempotency-Key'], 'admin-key-0001');
  assert.equal(sent.Authorization, 'Bearer access-secret');
});
