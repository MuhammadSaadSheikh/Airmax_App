const { jar } = require('./register.cjs');
const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
const { POST, DELETE } = require('../app/api/session/route.ts');
const routes = require('../app/api/backend/[...path]/route.ts');
const {
  getSession,
  ROLE_RECHECK_MS,
  SESSION_COOKIE,
  adminRequest,
  login,
  logout,
} = require('../lib/session.ts');
const { backend } = require('../lib/backend.ts');
const { allowedRoute } = require('../lib/route-security.ts');
const originalFetch = global.fetch;
const user = {
  id: 'admin-id',
  name: 'Operator',
  role: 'ADMIN',
  status: 'ACTIVE',
};
const tokens = {
  accessToken: 'access-secret',
  refreshToken: 'refresh-secret',
  user,
};
const envelope = data =>
  Response.json({ data, meta: { requestId: 'test-request' }, errors: [] });
const denied = status =>
  Response.json({ data: null, errors: [{ message: 'Denied' }] }, { status });
const request = (method, body, origin = 'https://admin.example') =>
  new Request('https://admin.example/api/session', {
    method,
    headers: { origin, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
let calls;
beforeEach(() => {
  process.env.AIRMAX_API_URL = 'https://api.example/api/v1';
  jar.clear();
  calls = [];
  global.fetch = async (url, init) => {
    calls.push({ path: new URL(url).pathname.replace('/api/v1', ''), init });
    if (String(url).endsWith('/auth/login')) return envelope(tokens);
    if (String(url).endsWith('/auth/logout'))
      return new Response(null, { status: 204 });
    if (String(url).endsWith('/users/me')) return envelope(user);
    return envelope([]);
  };
});
afterEach(() => {
  global.fetch = originalFetch;
});
async function signIn() {
  const response = await POST(
    request('POST', { identifier: 'admin@example.com', password: 'password' }),
  );
  assert.equal(response.status, 200);
  return jar.get(SESSION_COOKIE).value;
}
const proxy = (method, path, body) =>
  routes[method](
    new Request(`https://admin.example/api/backend${path}`, {
      method,
      headers: { origin: 'https://admin.example' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    {
      params: Promise.resolve({ path: path.split('?')[0].slice(1).split('/') }),
    },
  );

test('login consumes envelope, sets opaque HttpOnly session, and never returns JWTs', async () => {
  const response = await POST(
    request('POST', { identifier: 'admin@example.com', password: 'password' }),
  );
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.ok(!text.includes('secret'));
  const cookie = jar.get(SESSION_COOKIE);
  assert.equal(cookie.options.httpOnly, true);
  assert.equal(cookie.options.sameSite, 'lax');
  assert.notEqual(cookie.value, tokens.accessToken);
  assert.equal((await getSession(cookie.value)).user.role, 'ADMIN');
});

test('customer login is rejected and its refresh token is revoked', async () => {
  const fetch = global.fetch;
  global.fetch = (url, init) =>
    String(url).endsWith('/auth/login')
      ? Promise.resolve(
          envelope({ ...tokens, user: { ...user, role: 'CUSTOMER' } }),
        )
      : fetch(url, init);
  assert.equal(
    (
      await POST(
        request('POST', { identifier: 'customer', password: 'password' }),
      )
    ).status,
    403,
  );
  assert.equal(jar.size, 0);
  assert.equal(calls.at(-1).path, '/auth/logout');
});

test('missing sessions and cross-origin login/mutations are denied before backend calls', async () => {
  assert.equal((await proxy('GET', '/admin/customers')).status, 401);
  assert.equal(
    (await POST(request('POST', {}, 'https://evil.example'))).status,
    403,
  );
  assert.equal(calls.length, 0);
  const result = await routes.POST(
    new Request('https://admin.example/api/backend/admin/packages', {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
      body: '{}',
    }),
    { params: Promise.resolve({ path: ['admin', 'packages'] }) },
  );
  assert.equal(result.status, 403);
});

for (const [name, path, data] of [
  [
    'dashboard',
    '/reports/foundation',
    {
      customers: 2,
      subscriptions: 3,
      revenue: '4500.25',
      complaints: 1,
      technicians: 4,
    },
  ],
  ['customers', '/admin/customers', [{ id: 'customer', name: 'Customer' }]],
  [
    'complaints',
    '/admin/complaints',
    [{ id: 'complaint', status: 'ASSIGNED' }],
  ],
  ['payments', '/admin/payments', [{ id: 'payment', amount: '100.00' }]],
  [
    'subscriptions',
    '/admin/subscriptions',
    [{ id: 'subscription', status: 'ACTIVE' }],
  ],
  ['audit', '/admin/audit', [{ id: 'audit', action: 'CREATED' }]],
])
  test(`${name} loads through authenticated proxy with the frozen envelope`, async () => {
    await signIn();
    const fetch = global.fetch;
    global.fetch = (url, init) => {
      if (!String(url).endsWith(path)) return fetch(url, init);
      calls.push({ path: new URL(url).pathname.replace('/api/v1', ''), init });
      return Promise.resolve(envelope(data));
    };
    const response = await proxy('GET', path);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, data);
    // The role was confirmed at login, so the proxied call goes straight through.
    assert.equal(
      calls.find(call => call.path === path).init.headers.Authorization,
      'Bearer access-secret',
    );
    assert.equal(
      calls.some(call => call.path === '/users/me'),
      false,
    );
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });

test('cursor metadata survives proxy and mutations send only intended body', async () => {
  await signIn();
  const fetch = global.fetch;
  global.fetch = (url, init) =>
    String(url).includes('/admin/packages')
      ? Promise.resolve(
          Response.json({
            data: [],
            meta: { pagination: { hasMore: true, nextCursor: 'opaque' } },
          }),
        )
      : fetch(url, init);
  const response = await proxy('GET', '/admin/packages?limit=25');
  assert.equal((await response.json()).meta.pagination.nextCursor, 'opaque');
  assert.equal(
    (
      await proxy('POST', '/admin/packages', {
        name: 'Broadband',
        speedMbps: 100,
        price: 1000,
        billingPeriod: 'MONTHLY',
      })
    ).status,
    200,
  );
  assert.equal(
    (await proxy('GET', '/admin/customers?search=unsupported')).status,
    400,
  );
});

test('parallel expired requests rotate refresh token exactly once', async () => {
  const id = await signIn();
  let rotations = 0;
  global.fetch = async (url, init) => {
    if (String(url).endsWith('/auth/refresh')) {
      rotations++;
      await new Promise(resolve => setTimeout(resolve, 10));
      return envelope({
        ...tokens,
        accessToken: 'new-access',
        refreshToken: 'new-refresh',
      });
    }
    if (init.headers.Authorization === 'Bearer access-secret')
      return denied(401);
    return envelope(String(url).endsWith('/users/me') ? user : []);
  };
  await Promise.all(
    Array.from({ length: 5 }, () => adminRequest(id, '/admin/customers')),
  );
  assert.equal(rotations, 1);
  assert.equal((await getSession(id)).refreshToken, 'new-refresh');
});

test('expired refresh and changed administrator role invalidate local sessions', async () => {
  const id = await signIn();
  global.fetch = async () => denied(401);
  await assert.rejects(adminRequest(id, '/admin/customers'), { status: 401 });
  await assert.rejects(getSession(id), { status: 401 });
  global.fetch = async url =>
    envelope(
      String(url).endsWith('/auth/login')
        ? tokens
        : { ...user, role: 'CUSTOMER' },
    );
  const next = await login('admin', 'password');
  // Age the last role confirmation so the next request re-checks /users/me.
  const { sessionStore } = require('../lib/session-store.ts');
  const stale = await getSession(next);
  await sessionStore().set(next, {
    ...stale,
    verifiedAt: Date.now() - ROLE_RECHECK_MS,
  });
  await assert.rejects(adminRequest(next, '/admin/customers'), { status: 403 });
  await assert.rejects(getSession(next), { status: 401 });
});

test('logout revokes refresh token, clears cookie and invalidates session', async () => {
  const id = await signIn();
  assert.equal((await DELETE(request('DELETE'))).status, 204);
  assert.equal(jar.has(SESSION_COOKIE), false);
  await assert.rejects(getSession(id), { status: 401 });
  assert.equal(
    JSON.parse(calls.at(-1).init.body).refreshToken,
    'refresh-secret',
  );
  await logout(id);
});

test('network and server errors are sanitized; invalid envelopes fail closed', async () => {
  global.fetch = async () => {
    throw new Error('postgres://secret');
  };
  await assert.rejects(
    backend('/reports/foundation'),
    error => error.status === 503 && !error.message.includes('secret'),
  );
  global.fetch = async () => Response.json({ password: 'secret' });
  await assert.rejects(backend('/reports/foundation'), { status: 502 });
  global.fetch = async () =>
    Response.json(
      { errors: [{ message: 'database password secret' }] },
      { status: 500 },
    );
  await assert.rejects(
    backend('/reports/foundation'),
    error => !error.message.includes('secret'),
  );
});

test('proxy allowlist excludes arbitrary URLs and legacy audit writes', () => {
  assert.equal(allowedRoute('POST', '/admin/audit'), false);
  assert.equal(allowedRoute('GET', '//evil.example'), false);
  assert.equal(allowedRoute('GET', '/admin/audit/recent'), false);
  assert.equal(
    allowedRoute(
      'PATCH',
      '/admin/complaints/00000000-0000-4000-8000-000000000001/status',
    ),
    true,
  );
});

test('package and complaint writes preserve method/body and surface backend conflicts', async () => {
  await signIn();
  const fetch = global.fetch;
  const writes = [];
  global.fetch = async (url, init) => {
    if (['POST', 'PATCH'].includes(init.method)) {
      writes.push({
        url: String(url),
        method: init.method,
        body: JSON.parse(init.body),
      });
      if (String(url).includes('/complaints/'))
        return Response.json(
          {
            data: null,
            errors: [
              { code: 'CONFLICT', message: 'Invalid complaint transition' },
            ],
          },
          { status: 409 },
        );
      return envelope({ id: 'package' });
    }
    return fetch(url, init);
  };
  const id = '00000000-0000-4000-8000-000000000001';
  const packageBody = {
    name: 'Broadband',
    price: 123.45,
    speedMbps: 100,
    billingPeriod: 'MONTHLY',
  };
  assert.equal(
    (await proxy('POST', '/admin/packages', packageBody)).status,
    200,
  );
  assert.equal(
    (await proxy('PATCH', `/admin/packages/${id}`, { price: 150 })).status,
    200,
  );
  const conflict = await proxy('PATCH', `/admin/complaints/${id}/status`, {
    status: 'CLOSED',
    reason: 'Review',
  });
  assert.equal(conflict.status, 409);
  assert.match(
    (await conflict.json()).errors[0].message,
    /Invalid complaint transition/,
  );
  assert.deepEqual(
    writes.map(write => write.method),
    ['POST', 'PATCH', 'PATCH'],
  );
  assert.deepEqual(writes[0].body, packageBody);
  assert.deepEqual(writes[1].body, { price: 150 });
  assert.deepEqual(writes[2].body, { status: 'CLOSED', reason: 'Review' });
});
