require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} = require('@nestjs/common');
const { ConfigService } = require('@nestjs/config');
const { GUARDS_METADATA } = require('@nestjs/common/constants');
const {
  InvoiceStatus,
  PaymentStatus,
  Prisma,
  Role,
  UserStatus,
} = require('@prisma/client');
const { ROLES_KEY } = require('../dist/common/decorators/roles.decorator.js');
const { JwtAuthGuard } = require('../dist/common/guards/jwt-auth.guard.js');
const { RolesGuard } = require('../dist/common/guards/roles.guard.js');
const {
  createGlobalValidationPipe,
} = require('../dist/common/http/validation.js');
const { UsersController } = require('../dist/users/users.controller.js');
const { UsersService } = require('../dist/users/users.service.js');
const {
  ChangeUserStatusDto,
} = require('../dist/users/dto/change-user-status.dto.js');
const { CustomersService } = require('../dist/customers/customers.service.js');
const {
  ExternalConfig,
} = require('../dist/integrations/external/external.config.js');
const {
  CHECKOUT_PAYMENT_METHOD,
  ExternalPaymentService,
} = require('../dist/integrations/external/external-payment.service.js');
const {
  CustomerCheckoutController,
} = require('../dist/integrations/external/external.controller.js');
const { bootstrapAdmin, readInput } = require('../scripts/bootstrap-admin.js');

const adminId = '10000000-0000-4000-8000-000000000003';
const userId = '10000000-0000-4000-8000-000000000001';
const otherUserId = '10000000-0000-4000-8000-000000000002';
const customerId = '20000000-0000-4000-8000-000000000001';
const invoiceId = '50000000-0000-4000-8000-000000000001';
const paymentId = '60000000-0000-4000-8000-000000000001';

const actor = (overrides = {}) => ({
  sub: userId,
  role: Role.CUSTOMER,
  phone: '+923001234567',
  tokenType: 'access',
  jti: 'jti',
  ...overrides,
});
const admin = actor({ sub: adminId, role: Role.ADMIN });

async function validate(Dto, value) {
  const pipe = createGlobalValidationPipe();
  return pipe.transform(value, { type: 'body', metatype: Dto });
}

// ---------------------------------------------------------------- users

function usersHarness(status = UserStatus.PENDING) {
  const calls = { updates: [], revokes: [], audits: [], invalidated: [] };
  let current = status === null ? null : { status };
  const detail = () => ({
    id: userId,
    name: 'Customer',
    phone: '+923001234567',
    email: null,
    role: Role.CUSTOMER,
    status: current.status,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const transaction = {
    user: {
      findUnique: async () => current,
      findUniqueOrThrow: async () => detail(),
      update: async ({ data }) => {
        calls.updates.push(data);
        current = { status: data.status };
        return detail();
      },
    },
    refreshToken: {
      updateMany: async args => {
        calls.revokes.push(args);
        return { count: 1 };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        calls.audits.push(data);
        return data;
      },
    },
  };
  const prisma = { $transaction: async callback => callback(transaction) };
  const context = { getRequestId: () => 'req-123' };
  const userStatus = {
    invalidate: async id => {
      calls.invalidated.push(id);
    },
  };
  return { service: new UsersService(prisma, context, userStatus), calls };
}

test('user status route is admin-only, JWT-protected and validates the status', async () => {
  const handler = UsersController.prototype.changeStatus;
  assert.deepEqual(Reflect.getMetadata(ROLES_KEY, handler), [Role.ADMIN]);
  assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, UsersController), [
    JwtAuthGuard,
    RolesGuard,
  ]);
  await assert.rejects(validate(ChangeUserStatusDto, { status: 'ROOT' }));
  await assert.rejects(
    validate(ChangeUserStatusDto, { status: 'ACTIVE', role: 'ADMIN' }),
  );
  const valid = await validate(ChangeUserStatusDto, {
    status: 'ACTIVE',
    reason: 'KYC verified',
  });
  assert.equal(valid.status, UserStatus.ACTIVE);
});

test('admin activates a pending user and the change is audited', async () => {
  const { service, calls } = usersHarness(UserStatus.PENDING);
  const user = await service.changeStatus(
    userId,
    UserStatus.ACTIVE,
    'KYC verified',
    admin,
  );
  assert.equal(user.status, UserStatus.ACTIVE);
  assert.deepEqual(calls.updates, [{ status: UserStatus.ACTIVE }]);
  assert.equal(calls.revokes.length, 0);
  assert.deepEqual(calls.invalidated, [userId]);
  assert.deepEqual(calls.audits, [
    {
      actorId: adminId,
      action: 'user.status_changed',
      entityType: 'User',
      entityId: userId,
      requestId: 'req-123',
      metadata: {
        previousStatus: UserStatus.PENDING,
        currentStatus: UserStatus.ACTIVE,
        reason: 'KYC verified',
      },
    },
  ]);
});

test('suspending a user revokes every live refresh token', async () => {
  const { service, calls } = usersHarness(UserStatus.ACTIVE);
  await service.changeStatus(userId, UserStatus.SUSPENDED, undefined, admin);
  assert.equal(calls.revokes.length, 1);
  assert.deepEqual(calls.revokes[0].where, { userId, revokedAt: null });
  assert.equal(calls.audits[0].metadata.reason, undefined);
});

test('unchanged status writes nothing; self-change and missing users are refused', async () => {
  const same = usersHarness(UserStatus.ACTIVE);
  await same.service.changeStatus(userId, UserStatus.ACTIVE, undefined, admin);
  assert.equal(same.calls.updates.length, 0);
  assert.equal(same.calls.audits.length, 0);

  await assert.rejects(
    usersHarness().service.changeStatus(
      adminId,
      UserStatus.DISABLED,
      undefined,
      admin,
    ),
    ForbiddenException,
  );
  await assert.rejects(
    usersHarness(null).service.changeStatus(
      userId,
      UserStatus.ACTIVE,
      undefined,
      admin,
    ),
    NotFoundException,
  );
});

// ------------------------------------------------------------ customers

function customersHarness() {
  const updates = [];
  const record = {
    id: customerId,
    userId,
    accountNumber: 'AMX-1',
    name: 'Customer',
    status: 'ACTIVE',
    billingAddress: null,
    serviceAddress: null,
    cnic: null,
    connectionId: null,
    installationDate: null,
    routerDetails: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    user: { id: userId, phone: '+923001234567', email: null },
  };
  const repository = {
    findById: async () => record,
    update: async (_id, data) => {
      updates.push(data);
      return { ...record, ...data };
    },
  };
  return { service: new CustomersService(repository), updates };
}

test('customers may edit their name and addresses only', async () => {
  const { service, updates } = customersHarness();
  const updated = await service.updateCustomer(
    customerId,
    { name: 'New Name', serviceAddress: 'House 1' },
    actor(),
  );
  assert.equal(updated.name, 'New Name');
  assert.equal(updates.length, 1);

  for (const field of [
    { accountNumber: 'AMX-999' },
    { connectionId: 'PPPOE-1' },
    { cnic: '35202-1234567-1' },
    { installationDate: '2026-01-01T00:00:00.000Z' },
  ]) {
    await assert.rejects(
      service.updateCustomer(customerId, { name: 'X Y', ...field }, actor()),
      error =>
        error instanceof ForbiddenException &&
        error.message.includes(Object.keys(field)[0]),
    );
  }
  assert.equal(updates.length, 1);
});

test('administrators keep full control of operational customer fields', async () => {
  const { service, updates } = customersHarness();
  await service.updateCustomer(
    customerId,
    { accountNumber: 'AMX-2', connectionId: 'PPPOE-2' },
    admin,
  );
  assert.equal(updates[0].accountNumber, 'AMX-2');
  assert.equal(updates[0].connectionId, 'PPPOE-2');
});

test('another customer still cannot edit the profile', async () => {
  const { service } = customersHarness();
  await assert.rejects(
    service.updateCustomer(
      customerId,
      { name: 'Intruder' },
      actor({ sub: otherUserId }),
    ),
    ForbiddenException,
  );
});

// -------------------------------------------------------------- checkout

const checkoutValues = {
  PAYMENT_PROVIDER: 'stripe',
  PAYMENT_SECRET: 'sk_test_fake',
  PAYMENT_WEBHOOK_SECRET: 'whsec_fake',
  PAYMENT_CURRENCY: 'pkr',
  PAYMENT_PUBLISHABLE_KEY: 'pk_test_abc123',
};
const externalConfig = values => new ExternalConfig(new ConfigService(values));

function checkoutHarness({
  values = checkoutValues,
  invoice = {
    amount: new Prisma.Decimal('2500.00'),
    customerId,
    status: InvoiceStatus.PENDING,
  },
  ownerUserId = userId,
  pending = null,
} = {}) {
  const created = [];
  const provider = {
    created: [],
    async createPayment(input) {
      this.created.push(input);
      return {
        reference: 'pi_123',
        paymentId: input.paymentId,
        amount: input.amount,
        currency: input.currency,
        state: 'PENDING',
        clientSecret: 'pi_123_secret_abc',
      };
    },
  };
  const store = new Map();
  const tx = {
    $queryRaw: async strings =>
      strings.join('').includes('FROM "Invoice"') && invoice ? [invoice] : [],
    customer: {
      findUnique: async () => (ownerUserId ? { userId: ownerUserId } : null),
    },
    payment: {
      findFirst: async () => pending,
      create: async ({ data }) => {
        created.push(data);
        const record = {
          id: paymentId,
          status: PaymentStatus.PENDING,
          externalReference: null,
          amount: data.amount,
          invoice: { status: invoice.status },
        };
        store.set(paymentId, record);
        return { id: paymentId };
      },
      findUnique: async ({ where }) =>
        store.get(where.id) ?? {
          id: where.id,
          status: PaymentStatus.PENDING,
          externalReference: null,
          amount: invoice.amount,
          invoice: { status: invoice.status },
        },
      findUniqueOrThrow: async ({ where }) => ({
        id: where.id,
        status: PaymentStatus.PENDING,
        externalReference: null,
      }),
      update: async () => ({}),
    },
    paymentAttempt: {
      findFirst: async () => null,
      create: async () => ({}),
    },
  };
  const prisma = {
    $transaction: async callback => callback(tx),
    payment: tx.payment,
  };
  const service = new ExternalPaymentService(
    prisma,
    externalConfig(values),
    provider,
  );
  return { service, provider, created };
}

test('checkout routes require JWT; starting checkout is customer-only', () => {
  assert.deepEqual(
    Reflect.getMetadata(GUARDS_METADATA, CustomerCheckoutController).slice(
      0,
      2,
    ),
    [JwtAuthGuard, RolesGuard],
  );
  assert.deepEqual(
    Reflect.getMetadata(ROLES_KEY, CustomerCheckoutController.prototype.start),
    [Role.CUSTOMER],
  );
});

test('checkout config exposes only the publishable key, and only when complete', () => {
  assert.deepEqual(checkoutHarness().service.checkoutConfig(), {
    enabled: true,
    provider: 'stripe',
    publishableKey: 'pk_test_abc123',
    currency: 'pkr',
    merchantDisplayName: 'AIRMAX',
  });
  const withoutKey = { ...checkoutValues, PAYMENT_PUBLISHABLE_KEY: '' };
  assert.deepEqual(
    checkoutHarness({ values: withoutKey }).service.checkoutConfig(),
    { enabled: false },
  );
  assert.throws(
    () =>
      externalConfig({
        ...checkoutValues,
        PAYMENT_PUBLISHABLE_KEY: 'sk_live_x',
      }),
    /publishable key/,
  );
});

test('customer starts checkout for their own payable invoice', async () => {
  const { service, provider, created } = checkoutHarness();
  const session = await service.createCustomerCheckout(invoiceId, actor());
  assert.deepEqual(session, {
    paymentId,
    invoiceId,
    clientSecret: 'pi_123_secret_abc',
    publishableKey: 'pk_test_abc123',
    currency: 'pkr',
    merchantDisplayName: 'AIRMAX',
  });
  assert.equal(created.length, 1);
  assert.equal(created[0].method, CHECKOUT_PAYMENT_METHOD);
  assert.equal(created[0].status, PaymentStatus.PENDING);
  assert.ok(created[0].amount.equals(new Prisma.Decimal('2500.00')));
  assert.match(created[0].idempotencyKey, /^airmax:checkout:/);
  assert.equal(provider.created[0].amount, 250000);
  assert.equal(
    provider.created[0].idempotencyKey,
    `airmax:payment:${paymentId}`,
  );
});

test('a retried checkout resumes the pending checkout payment', async () => {
  const { service, created } = checkoutHarness({
    pending: { id: paymentId, method: CHECKOUT_PAYMENT_METHOD },
  });
  const session = await service.createCustomerCheckout(invoiceId, actor());
  assert.equal(session.paymentId, paymentId);
  assert.equal(created.length, 0);
});

test('checkout is refused when disabled, foreign, unpayable or already in progress', async () => {
  await assert.rejects(
    checkoutHarness({
      values: { ...checkoutValues, PAYMENT_PUBLISHABLE_KEY: '' },
    }).service.createCustomerCheckout(invoiceId, actor()),
    ServiceUnavailableException,
  );
  await assert.rejects(
    checkoutHarness({ invoice: null }).service.createCustomerCheckout(
      invoiceId,
      actor(),
    ),
    NotFoundException,
  );
  await assert.rejects(
    checkoutHarness({
      ownerUserId: otherUserId,
    }).service.createCustomerCheckout(invoiceId, actor()),
    ForbiddenException,
  );
  await assert.rejects(
    checkoutHarness({
      invoice: {
        amount: new Prisma.Decimal('2500.00'),
        customerId,
        status: InvoiceStatus.PAID,
      },
    }).service.createCustomerCheckout(invoiceId, actor()),
    ConflictException,
  );
  await assert.rejects(
    checkoutHarness({
      pending: { id: paymentId, method: 'CASH' },
    }).service.createCustomerCheckout(invoiceId, actor()),
    ConflictException,
  );
});

// ------------------------------------------------------- admin bootstrap

test('bootstrap input requires a name, E.164 phone and a 12+ character password', () => {
  assert.throws(
    () => readInput({}),
    /ADMIN_BOOTSTRAP_NAME[\s\S]*PHONE[\s\S]*PASSWORD/,
  );
  assert.throws(
    () =>
      readInput({
        ADMIN_BOOTSTRAP_NAME: 'Ops Admin',
        ADMIN_BOOTSTRAP_PHONE: '03001234567',
        ADMIN_BOOTSTRAP_PASSWORD: 'long-enough-password',
      }),
    /E\.164/,
  );
  assert.deepEqual(
    readInput({
      ADMIN_BOOTSTRAP_NAME: ' Ops Admin ',
      ADMIN_BOOTSTRAP_PHONE: '+923001234567',
      ADMIN_BOOTSTRAP_EMAIL: 'Ops@Airmax.PK',
      ADMIN_BOOTSTRAP_PASSWORD: 'long-enough-password',
    }),
    {
      name: 'Ops Admin',
      phone: '+923001234567',
      email: 'ops@airmax.pk',
      password: 'long-enough-password',
    },
  );
});

function bootstrapPrisma(adminCount) {
  const writes = { users: [], audits: [], locks: 0 };
  const tx = {
    $queryRaw: async () => {
      writes.locks += 1;
      return [];
    },
    user: {
      count: async () => adminCount,
      create: async ({ data }) => {
        writes.users.push(data);
        return { id: adminId };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        writes.audits.push(data);
        return data;
      },
    },
  };
  return { prisma: { $transaction: async callback => callback(tx) }, writes };
}

const bootstrapInput = {
  name: 'Ops Admin',
  phone: '+923001234567',
  email: undefined,
  password: 'long-enough-password',
};

test('bootstrap creates one ACTIVE administrator with a hashed password', async () => {
  const { prisma, writes } = bootstrapPrisma(0);
  const user = await bootstrapAdmin(prisma, bootstrapInput);
  assert.equal(user.id, adminId);
  assert.equal(writes.locks, 1);
  assert.equal(writes.users[0].role, Role.ADMIN);
  assert.equal(writes.users[0].status, UserStatus.ACTIVE);
  assert.notEqual(writes.users[0].passwordHash, bootstrapInput.password);
  assert.match(writes.users[0].passwordHash, /^\$2[aby]\$12\$/);
  assert.equal(writes.audits[0].action, 'user.admin_bootstrapped');
});

test('bootstrap refuses to run once any administrator exists', async () => {
  const { prisma, writes } = bootstrapPrisma(1);
  await assert.rejects(
    bootstrapAdmin(prisma, bootstrapInput),
    /administrator already exists/,
  );
  assert.equal(writes.users.length, 0);
});
