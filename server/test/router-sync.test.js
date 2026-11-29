require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ConfigService } = require('@nestjs/config');
const { Prisma, Role } = require('@prisma/client');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const {
  SubscriptionNetworkSync,
} = require('../dist/integrations/mikrotik/subscription-network-sync.service.js');
const {
  MikroTikError,
} = require('../dist/integrations/mikrotik/mikrotik.error.js');
const {
  SubscriptionsService,
} = require('../dist/subscriptions/subscriptions.service.js');
const {
  LinkNetworkAccountDto,
} = require('../dist/subscriptions/dto/subscription.dto.js');

const admin = { sub: '10000000-0000-4000-8000-000000000001', role: Role.ADMIN };

function fakeRedis() {
  let held = null;
  return {
    set: async (_key, token) => (held ? null : ((held = token), 'OK')),
    eval: async () => ((held = null), 1),
  };
}

/** One fake table of subscriptions, a router that records calls. */
function harness(rows, routerError) {
  const calls = [];
  const queries = [];
  const prisma = {
    subscription: {
      // A copy, like Prisma: later changes to the row are not seen.
      findUnique: async ({ where }) => {
        const found = rows.find(row => row.id === where.id);
        return found ? { ...found } : null;
      },
      updateMany: async ({ where, data }) => {
        const row = rows.find(item =>
          Object.entries(where).every(([key, value]) => item[key] === value),
        );
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      findMany: async ({ where }) => {
        queries.push(where);
        const drifted = row =>
          row.pppoeUsername && row.routerEnabled !== (row.status === 'ACTIVE');
        return rows.filter(drifted).map(({ id }) => ({ id }));
      },
    },
    invoice: {
      findUnique: async () => ({ subscriptionId: rows[0].id }),
    },
    // Profile drift: the package's profile differs from the applied one.
    $queryRaw: async () =>
      rows
        .filter(
          item =>
            item.pppoeUsername &&
            item.package?.routerProfile &&
            item.routerProfile !== item.package.routerProfile,
        )
        .map(({ id }) => ({ id })),
  };
  const network = {
    setUserAccess: async (username, enabled, source) => {
      if (routerError) throw routerError;
      calls.push({ username, enabled, source });
    },
    setUserProfile: async (username, profile) => {
      if (routerError) throw routerError;
      calls.push({ username, profile });
    },
  };
  const sync = new SubscriptionNetworkSync(
    prisma,
    network,
    fakeRedis(),
    new ConfigService({ ROUTER_SYNC_INTERVAL_MINUTES: '0' }),
  );
  return { sync, calls, rows, queries };
}

const row = (overrides = {}) => ({
  id: 's1',
  status: 'ACTIVE',
  packageId: 'p1',
  pppoeUsername: 'amx-1042',
  routerEnabled: null,
  routerProfile: null,
  package: { routerProfile: null },
  ...overrides,
});

test('an active subscription is enabled on the router and recorded', async () => {
  const { sync, calls, rows } = harness([row()]);
  assert.equal(await sync.sync('s1'), 'synced');
  assert.deepEqual(calls, [
    { username: 'amx-1042', enabled: true, source: 'subscription-sync' },
  ]);
  assert.equal(rows[0].routerEnabled, true);
  // Already confirmed: no second router call.
  assert.equal(await sync.sync('s1'), 'in_sync');
  assert.equal(calls.length, 1);
});

test('suspended, cancelled and expired service is disabled', async () => {
  for (const status of ['SUSPENDED', 'CANCELLED', 'EXPIRED', 'PENDING']) {
    const { sync, calls, rows } = harness([
      row({ status, routerEnabled: true }),
    ]);
    assert.equal(await sync.sync('s1'), 'synced');
    assert.equal(calls[0].enabled, false);
    assert.equal(rows[0].routerEnabled, false);
  }
});

test('nothing happens without a linked PPPoE account', async () => {
  const { sync, calls } = harness([row({ pppoeUsername: null })]);
  assert.equal(await sync.sync('s1'), 'no_account');
  assert.equal(await sync.sync('missing'), 'no_account');
  assert.deepEqual(calls, []);
});

test('a router failure leaves the subscription marked as unsynced', async () => {
  const down = harness([row()], new MikroTikError('TIMEOUT'));
  assert.equal(await down.sync.sync('s1'), 'failed');
  assert.equal(down.rows[0].routerEnabled, null);

  const unconfigured = harness([row()], new MikroTikError('NOT_CONFIGURED'));
  assert.equal(await unconfigured.sync.sync('s1'), 'not_configured');
  assert.equal(unconfigured.rows[0].routerEnabled, null);
});

test('a status change during the router call is not overwritten', async () => {
  const { sync, rows } = harness([row()]);
  const network = sync.network;
  sync.network = {
    setUserAccess: async (...args) => {
      rows[0].status = 'SUSPENDED'; // an admin acted meanwhile
      return network.setUserAccess(...args);
    },
  };
  await sync.sync('s1');
  assert.equal(rows[0].routerEnabled, null);
});

test('reconcile retries every drifted subscription and stops without a router', async () => {
  const rows = [
    row({ id: 'a' }),
    row({ id: 'b', status: 'SUSPENDED', routerEnabled: true }),
    row({ id: 'c', routerEnabled: true }),
    row({ id: 'd', pppoeUsername: null }),
  ];
  const { sync, calls } = harness(rows);
  assert.deepEqual(await sync.reconcile(), {
    checked: 2,
    synced: 2,
    failed: 0,
  });
  assert.deepEqual(
    calls.map(call => [call.username, call.enabled]),
    [
      ['amx-1042', true],
      ['amx-1042', false],
    ],
  );

  const offline = harness(
    [row({ id: 'a' }), row({ id: 'b' })],
    new MikroTikError('NOT_CONFIGURED'),
  );
  assert.equal((await offline.sync.reconcile()).checked, 1);
});

test('the package profile (speed) is applied before access', async () => {
  const { sync, calls, rows } = harness([
    row({ package: { routerProfile: '25M' } }),
  ]);
  assert.equal(await sync.sync('s1'), 'synced');
  assert.deepEqual(calls, [
    { username: 'amx-1042', profile: '25M' },
    { username: 'amx-1042', enabled: true, source: 'subscription-sync' },
  ]);
  assert.equal(rows[0].routerProfile, '25M');
  assert.equal(await sync.sync('s1'), 'in_sync');

  // A package change (or a new profile on the package) is a new speed.
  rows[0].package = { routerProfile: '50M' };
  assert.equal(await sync.sync('s1'), 'synced');
  assert.deepEqual(calls.at(-1), { username: 'amx-1042', profile: '50M' });
  assert.equal(rows[0].routerProfile, '50M');
});

test('a package without a profile leaves the speed alone', async () => {
  const { sync, calls } = harness([row({ routerEnabled: true })]);
  assert.equal(await sync.sync('s1'), 'in_sync');
  assert.deepEqual(calls, []);
});

test('reconcile also picks up profile changes', async () => {
  const { sync, calls } = harness([
    row({
      routerEnabled: true,
      routerProfile: '25M',
      package: { routerProfile: '50M' },
    }),
  ]);
  assert.deepEqual(await sync.reconcile(), {
    checked: 1,
    synced: 1,
    failed: 0,
  });
  assert.deepEqual(calls, [{ username: 'amx-1042', profile: '50M' }]);
});

test('payments sync the invoice subscription', async () => {
  const { sync, calls } = harness([row()]);
  assert.equal(await sync.syncInvoice('invoice-1'), 'synced');
  assert.equal(calls.length, 1);
});

test('the sync interval is validated', () => {
  assert.throws(
    () =>
      new SubscriptionNetworkSync(
        {},
        {},
        {},
        new ConfigService({ ROUTER_SYNC_INTERVAL_MINUTES: 'often' }),
      ),
    /0 to 1440/,
  );
});

function linking({ pppoeUsername = null, conflict = false } = {}) {
  const record = {
    id: '40000000-0000-4000-8000-000000000001',
    customerId: 'c1',
    packageId: 'p1',
    status: 'ACTIVE',
    pppoeUsername,
    routerEnabled: true,
    startsAt: new Date(),
    endsAt: null,
    cancelledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    customer: { userId: 'u1' },
    package: {
      id: 'p1',
      name: 'Fiber 25',
      description: null,
      speedMbps: 25,
      price: new Prisma.Decimal('2500'),
      billingPeriod: 'MONTHLY',
      features: [],
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    history: [],
  };
  const synced = [];
  const disabled = [];
  const service = new SubscriptionsService(
    {
      findById: async () => record,
      update: async (_id, data) => {
        if (conflict)
          throw new Prisma.PrismaClientKnownRequestError('taken', {
            code: 'P2002',
            clientVersion: 'test',
          });
        Object.assign(record, data);
        return record;
      },
    },
    { sync: async id => synced.push(id) },
    {
      setUserAccess: async (username, enabled) =>
        disabled.push([username, enabled]),
    },
  );
  return { service, record, synced, disabled };
}

test('an admin links a PPPoE account and the router follows', async () => {
  const { service, record, synced } = linking();
  const result = await service.linkNetworkAccount(record.id, 'amx-1042', admin);
  assert.equal(result.pppoeUsername, 'amx-1042');
  assert.equal(record.routerEnabled, null);
  assert.deepEqual(synced, [record.id]);
});

test('relinking disables the old account; duplicates and non-admins are refused', async () => {
  const moved = linking({ pppoeUsername: 'old-user' });
  await moved.service.linkNetworkAccount(moved.record.id, 'new-user', admin);
  assert.deepEqual(moved.disabled, [['old-user', false]]);

  await assert.rejects(
    linking({ conflict: true }).service.linkNetworkAccount(
      'id',
      'taken',
      admin,
    ),
    { status: 409 },
  );
  await assert.rejects(
    linking().service.linkNetworkAccount('id', 'x', {
      ...admin,
      role: Role.CUSTOMER,
    }),
    { status: 403 },
  );
});

test('PPPoE usernames are validated; null unlinks', () => {
  const errors = value =>
    validateSync(
      plainToInstance(LinkNetworkAccountDto, { pppoeUsername: value }),
    ).length;
  assert.equal(errors('amx-1042'), 0);
  assert.equal(errors('ali.raza@dha5'), 0);
  assert.equal(errors(null), 0);
  assert.equal(errors(''), 1);
  assert.equal(errors('has space'), 1);
  assert.equal(errors('x'.repeat(65)), 1);
});
