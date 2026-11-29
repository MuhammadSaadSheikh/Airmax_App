require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { RequestMethod } = require('@nestjs/common');
const { PATH_METADATA, METHOD_METADATA } = require('@nestjs/common/constants');
const {
  BillingPeriod,
  InvoiceStatus,
  PackageStatus,
  Prisma,
  Role,
  SubscriptionStatus,
} = require('@prisma/client');
const { AdminController } = require('../dist/admin/admin.controller.js');
const { AdminService } = require('../dist/admin/admin.service.js');
const {
  AdminPackageResponseDto,
} = require('../dist/admin/dto/admin-response.dto.js');
const {
  SubscriptionsController,
} = require('../dist/subscriptions/subscriptions.controller.js');
const {
  SubscriptionsService,
} = require('../dist/subscriptions/subscriptions.service.js');

const noSync = {
  sync: async () => 'no_account',
  syncInvoice: async () => 'no_account',
  syncPayment: async () => 'no_account',
};
const noNetwork = { setUserAccess: async () => undefined };

const now = new Date('2026-11-01T00:00:00.000Z');
const admin = { sub: '10000000-0000-4000-8000-000000000001', role: Role.ADMIN };

function route(Controller, name) {
  const handler = Controller.prototype[name];
  return [
    Reflect.getMetadata(METHOD_METADATA, handler),
    Reflect.getMetadata(PATH_METADATA, handler),
  ];
}

function customerRecord(overrides = {}) {
  return {
    id: '20000000-0000-4000-8000-000000000001',
    userId: admin.sub,
    accountNumber: 'AMX-0001',
    name: 'Ali Raza',
    status: 'ACTIVE',
    billingAddress: null,
    serviceAddress: 'DHA Phase 5',
    connectionId: null,
    installationDate: null,
    createdAt: now,
    updatedAt: now,
    user: { phone: '+923001234567', email: null },
    ...overrides,
  };
}

test('mobile admin routes are registered', () => {
  const { GET, POST, PATCH } = RequestMethod;
  assert.deepEqual(route(AdminController, 'createCustomer'), [
    POST,
    'customers',
  ]);
  assert.deepEqual(route(AdminController, 'updateCustomer'), [
    PATCH,
    'customers/:id',
  ]);
  assert.deepEqual(route(AdminController, 'listInvoices'), [GET, 'invoices']);
  assert.deepEqual(route(AdminController, 'billingSummary'), [
    GET,
    'billing/summary',
  ]);
  assert.deepEqual(route(SubscriptionsController, 'suspend'), [
    PATCH,
    ':id/suspend',
  ]);
});

test('onboarding creates an OTP-only account with a generated account number', async () => {
  let received;
  const service = new AdminService(
    {
      createCustomer: async input => {
        received = input;
        return customerRecord({ accountNumber: input.accountNumber });
      },
    },
    {},
    {},
  );
  const created = await service.createCustomer({
    name: 'Ali Raza',
    phone: '+923001234567',
  });
  assert.match(received.accountNumber, /^AMX-[0-9A-F]{8}$/);
  assert.match(received.passwordHash, /^\$2[aby]\$12\$/);
  assert.equal(created.accountNumber, received.accountNumber);
  assert.equal(created.phone, '+923001234567');
});

test('duplicate customer identity is a conflict, a missing one is not found', async () => {
  const prismaError = code =>
    new Prisma.PrismaClientKnownRequestError('conflict', {
      code,
      clientVersion: 'test',
    });
  const failing = code =>
    new AdminService(
      {
        createCustomer: async () => {
          throw prismaError(code);
        },
        updateCustomer: async () => {
          throw prismaError(code);
        },
      },
      {},
      {},
    );
  await assert.rejects(
    failing('P2002').createCustomer({ name: 'Ali', phone: '+923001234567' }),
    { status: 409 },
  );
  await assert.rejects(failing('P2025').updateCustomer('id', { name: 'Ali' }), {
    status: 404,
  });
});

test('invoices list pages and maps snapshots', async () => {
  let status;
  const service = new AdminService(
    {
      findInvoices: async (_page, value) => {
        status = value;
        return [
          {
            id: '60000000-0000-4000-8000-000000000001',
            number: 'INV-1',
            customerId: customerRecord().id,
            subscriptionId: '40000000-0000-4000-8000-000000000001',
            customerNameSnapshot: 'Ali Raza',
            customerPhoneSnapshot: '+923001234567',
            packageNameSnapshot: 'Fiber 25',
            packageSpeedSnapshot: 25,
            amount: new Prisma.Decimal('2500.00'),
            billingPeriod: BillingPeriod.MONTHLY,
            periodStart: now,
            periodEnd: now,
            dueAt: now,
            status: InvoiceStatus.PENDING,
            paidAt: null,
            cancelledAt: null,
            createdAt: now,
            updatedAt: now,
            customer: { accountNumber: 'AMX-0001', connectionId: 'CN-1' },
            subscription: { packageId: '30000000-0000-4000-8000-000000000001' },
          },
        ];
      },
    },
    {},
    {},
  );
  const page = await service.listInvoices({ status: InvoiceStatus.PENDING });
  assert.equal(status, InvoiceStatus.PENDING);
  assert.equal(page.items[0].invoiceNumber, 'INV-1');
  assert.equal(page.items[0].amount, '2500');
  assert.equal(page.items[0].connectionId, 'CN-1');
});

test('admin packages report their live subscriber count', () => {
  const dto = new AdminPackageResponseDto({
    id: '30000000-0000-4000-8000-000000000001',
    name: 'Fiber 25',
    description: null,
    speedMbps: 25,
    price: new Prisma.Decimal('2500.00'),
    billingPeriod: BillingPeriod.MONTHLY,
    features: [],
    status: PackageStatus.ACTIVE,
    createdAt: now,
    updatedAt: now,
    _count: { subscriptions: 3 },
  });
  assert.equal(dto.subscriberCount, 3);
});

function subscriptionRepository(status) {
  const record = {
    id: '40000000-0000-4000-8000-000000000001',
    customerId: customerRecord().id,
    packageId: '30000000-0000-4000-8000-000000000001',
    status,
    startsAt: now,
    endsAt: null,
    cancelledAt: null,
    pppoeUsername: null,
    createdAt: now,
    updatedAt: now,
    customer: { userId: admin.sub },
    package: {
      id: '30000000-0000-4000-8000-000000000001',
      name: 'Fiber 25',
      description: null,
      speedMbps: 25,
      price: new Prisma.Decimal('2500.00'),
      billingPeriod: BillingPeriod.MONTHLY,
      features: [],
      status: PackageStatus.ACTIVE,
      createdAt: now,
      updatedAt: now,
    },
    history: [],
  };
  return {
    updates: [],
    findById: async () => record,
    async update(id, data) {
      this.updates.push(data);
      record.status = data.status;
      return { ...record };
    },
  };
}

test('only an admin can suspend, and only an active subscription', async () => {
  const active = subscriptionRepository(SubscriptionStatus.ACTIVE);
  const service = new SubscriptionsService(active, noSync, noNetwork);
  await assert.rejects(
    service.suspendSubscription('id', { ...admin, role: Role.CUSTOMER }),
    { status: 403 },
  );
  await assert.rejects(
    new SubscriptionsService(
      subscriptionRepository(SubscriptionStatus.PENDING),
      noSync,
      noNetwork,
    ).suspendSubscription('id', admin),
    { status: 409 },
  );
  const suspended = await service.suspendSubscription('id', admin);
  assert.equal(suspended.status, SubscriptionStatus.SUSPENDED);
  const history = active.updates[0].history.create;
  assert.equal(history.currentStatus, SubscriptionStatus.SUSPENDED);
  // Billing automation only restores its own AUTOMATION_SUSPENDED event.
  assert.equal(history.metadata.event, 'SUSPENDED');
});

test('office payments and refunds notify the customer; failures do not', () => {
  const {
    paymentChanged,
  } = require('../dist/notifications/notify-customer.js');
  const payment = status => ({
    id: 'p1',
    invoiceId: 'i1',
    customerId: 'c1',
    amount: '2500',
    status,
  });
  assert.equal(
    paymentChanged(payment('SUCCESS')).notice.title,
    'Payment received',
  );
  assert.equal(
    paymentChanged(payment('REFUNDED')).notice.title,
    'Refund completed',
  );
  assert.equal(paymentChanged(payment('FAILED')), null);
  assert.equal(paymentChanged(payment('PENDING')), null);
});
