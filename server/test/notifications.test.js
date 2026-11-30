require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NotFoundException } = require('@nestjs/common');
const { ConfigService } = require('@nestjs/config');
const { JwtService } = require('@nestjs/jwt');
const { Reflector } = require('@nestjs/core');
const { lastValueFrom, of } = require('rxjs');
const {
  NotificationsService,
} = require('../dist/notifications/notifications.service.js');
const {
  NotificationsGateway,
} = require('../dist/notifications/notifications.gateway.js');
const {
  NotificationsController,
} = require('../dist/notifications/notifications.controller.js');
const {
  NOTIFY_CUSTOMER_KEY,
  NotifyCustomerInterceptor,
  invoiceIssued,
  invoiceStatusChanged,
} = require('../dist/notifications/notify-customer.js');
const {
  InvoicesController,
} = require('../dist/invoices/invoices.controller.js');
const {
  ComplaintsController,
} = require('../dist/complaints/complaints.controller.js');

const securityValues = {
  JWT_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  JWT_ISSUER: 'airmax',
  JWT_AUDIENCE: 'airmax-clients',
  OTP_PEPPER: 'c'.repeat(32),
};
const config = new ConfigService(securityValues);
const jwt = new JwtService();

function notificationsHarness({ pushEnabled = false, pushFails = false } = {}) {
  const sent = { sockets: [], pushes: [], rows: [] };
  const prisma = {
    notification: {
      create: async ({ data }) => {
        const row = { id: `n-${sent.rows.length + 1}`, readAt: null, ...data };
        sent.rows.push(row);
        return row;
      },
    },
    customer: {
      findUnique: async ({ where }) =>
        where.id === 'customer-1' ? { userId: 'user-1' } : null,
    },
  };
  const gateway = {
    sendToUser: (userId, event, payload) =>
      sent.sockets.push({ userId, event, id: payload.id }),
  };
  const external = { enabled: () => pushEnabled };
  const push = {
    send: async (userId, title) => {
      if (pushFails) throw new Error('provider down');
      sent.pushes.push({ userId, title });
    },
  };
  return {
    service: new NotificationsService(prisma, gateway, external, push),
    sent,
  };
}

const notice = {
  kind: 'billing',
  title: 'New invoice INV-1',
  message: 'PKR 2,500 is due on 2026-11-01.',
  data: { invoiceId: 'invoice-1' },
};

test('a customer notice is stored, sent to the socket room and pushed', async () => {
  const { service, sent } = notificationsHarness({ pushEnabled: true });
  const row = await service.notifyCustomer('customer-1', notice);
  assert.equal(row.userId, 'user-1');
  assert.deepEqual(row.data, { kind: 'billing', invoiceId: 'invoice-1' });
  assert.deepEqual(sent.sockets, [
    { userId: 'user-1', event: 'notification', id: row.id },
  ]);
  assert.deepEqual(sent.pushes, [
    { userId: 'user-1', title: 'New invoice INV-1' },
  ]);
});

test('push is skipped when disabled and a push failure keeps the stored notice', async () => {
  const disabled = notificationsHarness();
  await disabled.service.notifyCustomer('customer-1', notice);
  assert.equal(disabled.sent.pushes.length, 0);
  assert.equal(disabled.sent.rows.length, 1);

  const failing = notificationsHarness({ pushEnabled: true, pushFails: true });
  const row = await failing.service.notifyCustomer('customer-1', notice);
  assert.ok(row.id);
  assert.equal(
    await failing.service.notifyCustomer('missing-customer', notice),
    null,
  );
});

test('invoice and complaint changes notify the customer after success', async () => {
  assert.ok(
    Reflect.getMetadata(
      NOTIFY_CUSTOMER_KEY,
      InvoicesController.prototype.create,
    ),
  );
  assert.ok(
    Reflect.getMetadata(
      NOTIFY_CUSTOMER_KEY,
      ComplaintsController.prototype.updateStatus,
    ),
  );
  const notified = [];
  const interceptor = new NotifyCustomerInterceptor(new Reflector(), {
    notifyCustomerSafely: async (customerId, payload) =>
      notified.push({ customerId, title: payload.title }),
  });
  const invoice = {
    id: 'invoice-1',
    customerId: 'customer-1',
    invoiceNumber: 'INV-1',
    amount: '2500.00',
    dueDate: new Date('2026-11-01T00:00:00.000Z'),
    status: 'PENDING',
  };
  const context = {
    getHandler: () => InvoicesController.prototype.create,
  };
  const result = await lastValueFrom(
    interceptor.intercept(context, { handle: () => of(invoice) }),
  );
  assert.equal(result, invoice);
  assert.deepEqual(notified, [
    { customerId: 'customer-1', title: 'New invoice INV-1' },
  ]);
  assert.match(invoiceIssued(invoice).notice.message, /due on 2026-11-01/);
});

test('a draft invoice is never announced; issuing it is, once', () => {
  const draft = {
    id: 'invoice-1',
    customerId: 'customer-1',
    invoiceNumber: 'INV-1',
    amount: '2500.00',
    dueDate: new Date('2026-11-01T00:00:00.000Z'),
    status: 'DRAFT',
  };
  assert.equal(invoiceIssued(draft), null);
  assert.equal(invoiceStatusChanged(draft), null);
  const issued = invoiceStatusChanged({ ...draft, status: 'PENDING' });
  assert.equal(issued.notice.title, 'New invoice INV-1');
  assert.match(issued.notice.message, /due on 2026-11-01/);
  assert.equal(
    invoiceStatusChanged({ ...draft, status: 'OVERDUE' }).notice.title,
    'Invoice INV-1 overdue',
  );
});

async function accessToken(sub) {
  return jwt.signAsync(
    { sub, tokenType: 'access', role: 'CUSTOMER', phone: '+92300', jti: 'j' },
    {
      secret: securityValues.JWT_SECRET,
      issuer: 'airmax',
      audience: 'airmax-clients',
      algorithm: 'HS256',
    },
  );
}

function socket(token) {
  const joined = [];
  return {
    joined,
    disconnected: false,
    handshake: { auth: token ? { token } : {}, headers: {} },
    join: async room => joined.push(room),
    disconnect() {
      this.disconnected = true;
    },
  };
}

test('sockets join only their own room, admins also join admin, others are dropped', async () => {
  const states = new Map([
    ['customer-user', { role: 'CUSTOMER', status: 'ACTIVE' }],
    ['admin-user', { role: 'ADMIN', status: 'ACTIVE' }],
    ['suspended-user', { role: 'CUSTOMER', status: 'SUSPENDED' }],
  ]);
  const gateway = new NotificationsGateway(jwt, config, {
    get: async id => states.get(id) ?? null,
  });

  const customer = socket(await accessToken('customer-user'));
  await gateway.handleConnection(customer);
  assert.deepEqual(customer.joined, ['user:customer-user']);
  assert.equal(customer.disconnected, false);

  const admin = socket(await accessToken('admin-user'));
  await gateway.handleConnection(admin);
  assert.deepEqual(admin.joined, ['user:admin-user', 'admin']);

  for (const client of [
    socket(),
    socket('not-a-jwt'),
    socket(await accessToken('suspended-user')),
  ]) {
    await gateway.handleConnection(client);
    assert.equal(client.disconnected, true);
    assert.deepEqual(client.joined, []);
  }
});

test('marking a notification read is owner-scoped and 404s otherwise', async () => {
  const updates = [];
  const controller = new NotificationsController({
    notification: {
      updateMany: async args => {
        updates.push(args);
        return { count: args.where.userId === 'user-1' ? 1 : 0 };
      },
      findUniqueOrThrow: async ({ where }) => ({ id: where.id }),
    },
  });
  const id = '70000000-0000-4000-8000-000000000001';
  assert.deepEqual(await controller.read(id, { sub: 'user-1' }), { id });
  await assert.rejects(
    controller.read(id, { sub: 'user-2' }),
    NotFoundException,
  );
  assert.deepEqual(updates[1].where, { id, userId: 'user-2' });
  await controller.readAll({ sub: 'user-1' });
  assert.deepEqual(updates[2].where, { userId: 'user-1', readAt: null });
});
