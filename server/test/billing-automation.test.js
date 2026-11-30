require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ConfigService } = require('@nestjs/config');
const { Prisma } = require('@prisma/client');
const {
  SubscriptionNetworkSync,
} = require('../dist/integrations/mikrotik/subscription-network-sync.service.js');
const {
  AUTOMATION_SUSPENDED,
  BillingAutomationService,
  addBillingPeriod,
  automationInvoiceNumber,
} = require('../dist/billing/billing-automation.service.js');
const {
  loadBillingAutomationConfig,
} = require('../dist/billing/billing-automation.config.js');
const {
  MikroTikError,
} = require('../dist/integrations/mikrotik/mikrotik.error.js');

const now = new Date('2026-10-18T12:00:00.000Z');
const DAY = 86_400_000;

function fakeRedis({ locked = false } = {}) {
  const calls = { released: 0 };
  return {
    calls,
    set: async () => (locked ? null : 'OK'),
    eval: async () => {
      calls.released += 1;
      return 1;
    },
  };
}

function harness({
  invoices = [],
  subscriptions = [],
  values = {},
  locked = false,
  networkError,
} = {}) {
  const state = {
    invoices: invoices.map(item => ({ ...item })),
    subscriptions: subscriptions.map(item => ({ history: [], ...item })),
    created: [],
    invoiceEvents: [],
    history: [],
    network: [],
    notices: [],
  };
  const matchesInvoice = (invoice, where = {}) =>
    (!where.status || invoice.status === where.status) &&
    (!where.dueAt?.lt || invoice.dueAt < where.dueAt.lt);
  const tx = {
    invoice: {
      updateMany: async ({ where, data }) => {
        const invoice = state.invoices.find(
          item => item.id === where.id && item.status === where.status,
        );
        if (!invoice) return { count: 0 };
        Object.assign(invoice, data);
        return { count: 1 };
      },
    },
    invoiceEvent: {
      create: async ({ data }) => state.invoiceEvents.push(data),
    },
    subscription: {
      updateMany: async ({ where, data }) => {
        const sub = state.subscriptions.find(
          item => item.id === where.id && item.status === where.status,
        );
        if (!sub) return { count: 0 };
        Object.assign(sub, data);
        return { count: 1 };
      },
    },
    subscriptionHistory: {
      create: async ({ data }) => {
        state.history.push(data);
        state.subscriptions
          .find(item => item.id === data.subscriptionId)
          .history.unshift({ metadata: data.metadata });
      },
    },
  };
  const prisma = {
    $transaction: async callback => callback(tx),
    invoice: {
      findMany: async ({ where }) =>
        state.invoices.filter(invoice => matchesInvoice(invoice, where)),
      create: async ({ data }) => {
        if (state.invoices.some(item => item.number === data.number))
          throw new Prisma.PrismaClientKnownRequestError('duplicate', {
            code: 'P2002',
            clientVersion: 'test',
          });
        const invoice = { id: `inv-${state.created.length + 1}`, ...data };
        state.created.push(invoice);
        state.invoices.push(invoice);
        return invoice;
      },
    },
    subscription: {
      findUnique: async ({ where }) =>
        state.subscriptions.find(item => item.id === where.id) ?? null,
      updateMany: (...args) => tx.subscription.updateMany(...args),
      findMany: async ({ where, skip }) => {
        if (skip) return [];
        return state.subscriptions
          .filter(sub => sub.status === where.status)
          .filter(sub => {
            const related = state.invoices.filter(
              invoice => invoice.subscriptionId === sub.id,
            );
            if (where.invoices?.some)
              return related.some(invoice =>
                matchesInvoice(invoice, where.invoices.some),
              );
            if (where.invoices?.none)
              return !related.some(invoice =>
                matchesInvoice(invoice, where.invoices.none),
              );
            return true;
          })
          .map(sub => ({
            ...sub,
            invoices: state.invoices
              .filter(
                invoice =>
                  invoice.subscriptionId === sub.id &&
                  invoice.status !== 'CANCELLED',
              )
              .sort((a, b) => b.periodEnd - a.periodEnd)
              .slice(0, 1),
          }));
      },
    },
  };
  const network = {
    setUserAccess: async (username, enabled) => {
      if (networkError) throw networkError;
      state.network.push({ username, enabled });
    },
  };
  const notifications = {
    notifyCustomerSafely: async (customerId, notice) =>
      state.notices.push({ customerId, title: notice.title }),
  };
  const redis = fakeRedis({ locked });
  const service = new BillingAutomationService(
    prisma,
    redis,
    notifications,
    new SubscriptionNetworkSync(
      prisma,
      network,
      redis,
      new ConfigService({ ROUTER_SYNC_INTERVAL_MINUTES: '0' }),
    ),
    new ConfigService(values),
  );
  return { service, state, redis };
}

const subscription = (overrides = {}) => ({
  id: 'abcdef12-0000-4000-8000-000000000001',
  customerId: 'customer-1',
  status: 'ACTIVE',
  startsAt: new Date('2026-09-20T00:00:00.000Z'),
  endsAt: null,
  pppoeUsername: 'amx-1042',
  package: {
    id: 'package-1',
    name: 'Air 25',
    speedMbps: 25,
    price: new Prisma.Decimal('2500.00'),
    billingPeriod: 'MONTHLY',
  },
  customer: { name: 'Customer', user: { phone: '+923001234567' } },
  ...overrides,
});

test('billing periods add calendar months and clamp to month end', () => {
  const jan31 = new Date('2026-01-31T05:00:00.000Z');
  assert.equal(
    addBillingPeriod(jan31, 'MONTHLY').toISOString(),
    '2026-02-28T05:00:00.000Z',
  );
  assert.equal(
    addBillingPeriod(jan31, 'QUARTERLY').toISOString(),
    '2026-04-30T05:00:00.000Z',
  );
  assert.equal(
    addBillingPeriod(
      new Date('2026-03-15T00:00:00.000Z'),
      'ANNUAL',
    ).toISOString(),
    '2027-03-15T00:00:00.000Z',
  );
  assert.equal(
    automationInvoiceNumber(
      new Date('2026-10-20T00:00:00.000Z'),
      'abcdef12-xyz',
    ),
    'INV-20261020-ABCDEF12',
  );
});

test('configuration defaults keep the scheduler and suspension off', () => {
  assert.deepEqual(loadBillingAutomationConfig(new ConfigService({})), {
    enabled: false,
    intervalMinutes: 15,
    invoiceLeadDays: 5,
    paymentTermsDays: 7,
    suspensionEnabled: false,
    suspensionGraceDays: 7,
  });
  assert.throws(
    () =>
      loadBillingAutomationConfig(
        new ConfigService({ BILLING_SUSPENSION_ENABLED: 'yes' }),
      ),
    /true or false/,
  );
});

test('a concurrent run is skipped while another replica holds the lock', async () => {
  const { service, redis } = harness({ locked: true });
  assert.equal((await service.runOnce(now)).skipped, true);
  assert.equal(redis.calls.released, 0);
});

test('pending invoices past due become OVERDUE once, with an event and a notice', async () => {
  const { service, state, redis } = harness({
    invoices: [
      {
        id: 'i1',
        number: 'INV-1',
        customerId: 'c1',
        status: 'PENDING',
        dueAt: new Date(now - DAY),
      },
      {
        id: 'i2',
        number: 'INV-2',
        customerId: 'c2',
        status: 'PENDING',
        dueAt: new Date(+now + DAY),
      },
    ],
  });
  const summary = await service.runOnce(now);
  assert.equal(summary.overdue, 1);
  assert.equal(state.invoices[0].status, 'OVERDUE');
  assert.equal(state.invoices[1].status, 'PENDING');
  assert.equal(state.invoiceEvents[0].metadata.event, 'AUTOMATION_OVERDUE');
  assert.deepEqual(state.notices, [
    { customerId: 'c1', title: 'Invoice INV-1 is overdue' },
  ]);
  assert.equal(redis.calls.released, 1);
});

test('the next invoice is issued inside the lead window and never twice', async () => {
  const current = {
    id: 'i0',
    number: 'INV-OLD',
    subscriptionId: 'abcdef12-0000-4000-8000-000000000001',
    status: 'PAID',
    periodEnd: new Date('2026-10-20T00:00:00.000Z'),
    dueAt: new Date('2026-09-27T00:00:00.000Z'),
  };
  const { service, state } = harness({
    invoices: [current],
    subscriptions: [subscription()],
  });
  assert.equal((await service.runOnce(now)).generated, 1);
  const invoice = state.created[0];
  assert.equal(invoice.number, 'INV-20261020-ABCDEF12');
  assert.equal(invoice.status, 'PENDING');
  assert.equal(invoice.periodStart.toISOString(), '2026-10-20T00:00:00.000Z');
  assert.equal(invoice.periodEnd.toISOString(), '2026-11-20T00:00:00.000Z');
  assert.equal(invoice.dueAt.toISOString(), '2026-10-27T00:00:00.000Z');
  assert.ok(invoice.amount.equals(new Prisma.Decimal('2500.00')));

  // Next run: the new invoice is the latest, and its period is outside the window.
  assert.equal((await service.runOnce(now)).generated, 0);
  assert.equal(state.created.length, 1);
});

test('subscriptions outside the window or past their end date are not invoiced', async () => {
  const far = subscription({ startsAt: new Date(+now + 30 * DAY) });
  const ended = subscription({
    id: 'ffffffff-0000-4000-8000-000000000002',
    startsAt: new Date(+now - DAY),
    endsAt: new Date(+now - DAY),
  });
  const { service } = harness({ subscriptions: [far, ended] });
  assert.equal((await service.runOnce(now)).generated, 0);
});

const overdueInvoice = {
  id: 'i9',
  number: 'INV-9',
  customerId: 'customer-1',
  subscriptionId: 'abcdef12-0000-4000-8000-000000000001',
  status: 'OVERDUE',
  dueAt: new Date(+now - 10 * DAY),
  periodEnd: new Date(+now + 20 * DAY),
};

test('suspension stays off unless explicitly enabled', async () => {
  const { service, state } = harness({
    invoices: [overdueInvoice],
    subscriptions: [subscription()],
  });
  assert.equal((await service.runOnce(now)).suspended, 0);
  assert.equal(state.subscriptions[0].status, 'ACTIVE');
});

test('past the grace period service is suspended and the PPPoE user disabled', async () => {
  const { service, state } = harness({
    invoices: [overdueInvoice],
    subscriptions: [subscription()],
    values: { BILLING_SUSPENSION_ENABLED: 'true' },
  });
  const summary = await service.runOnce(now);
  assert.equal(summary.suspended, 1);
  assert.equal(state.subscriptions[0].status, 'SUSPENDED');
  assert.equal(state.history[0].metadata.event, AUTOMATION_SUSPENDED);
  assert.deepEqual(state.network, [{ username: 'amx-1042', enabled: false }]);
  assert.ok(state.notices.some(notice => notice.title === 'Service suspended'));

  // Once paid, the next run restores service and re-enables the user.
  state.invoices[0].status = 'PAID';
  const next = await service.runOnce(now);
  assert.equal(next.restored, 1);
  assert.equal(state.subscriptions[0].status, 'ACTIVE');
  assert.deepEqual(state.network.at(-1), {
    username: 'amx-1042',
    enabled: true,
  });
});

test('a manual suspension is never restored automatically', async () => {
  const { service, state } = harness({
    subscriptions: [
      subscription({
        status: 'SUSPENDED',
        history: [{ metadata: { event: 'ADMIN_SUSPENDED' } }],
      }),
    ],
  });
  assert.equal((await service.runOnce(now)).restored, 0);
  assert.equal(state.subscriptions[0].status, 'SUSPENDED');
});

test('router failures are counted; an unconfigured router is not a failure', async () => {
  const failing = harness({
    invoices: [overdueInvoice],
    subscriptions: [subscription()],
    values: { BILLING_SUSPENSION_ENABLED: 'true' },
    networkError: new MikroTikError('NETWORK_FAILURE'),
  });
  const summary = await failing.service.runOnce(now);
  assert.equal(summary.suspended, 1);
  assert.equal(summary.provisioningFailures, 1);

  const unconfigured = harness({
    invoices: [overdueInvoice],
    subscriptions: [subscription()],
    values: { BILLING_SUSPENSION_ENABLED: 'true' },
    networkError: new MikroTikError('NOT_CONFIGURED'),
  });
  assert.equal(
    (await unconfigured.service.runOnce(now)).provisioningFailures,
    0,
  );
});
