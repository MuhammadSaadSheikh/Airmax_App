require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { GUARDS_METADATA, PATH_METADATA } = require('@nestjs/common/constants');
const { Role, WorkOrderStatus } = require('@prisma/client');
const { AdminController } = require('../dist/admin/admin.controller.js');
const { AdminService } = require('../dist/admin/admin.service.js');
const { ROLES_KEY } = require('../dist/common/decorators/roles.decorator.js');
const {
  ComplaintsController,
} = require('../dist/complaints/complaints.controller.js');
const { ReportsService } = require('../dist/reports/reports.service.js');
const {
  WorkOrdersController,
} = require('../dist/work-orders/work-orders.controller.js');
const {
  WorkOrdersService,
} = require('../dist/work-orders/work-orders.service.js');

test('admin contract is JWT protected and ADMIN-only', () => {
  assert.equal(Reflect.getMetadata(PATH_METADATA, AdminController), 'admin');
  assert.deepEqual(Reflect.getMetadata(ROLES_KEY, AdminController), [
    Role.ADMIN,
  ]);
  const guards = Reflect.getMetadata(GUARDS_METADATA, AdminController) ?? [];
  assert.deepEqual(
    guards.map(guard => guard.name),
    ['JwtAuthGuard', 'RolesGuard'],
  );
});

test('admin controller exposes the required additive routes', () => {
  const paths = Object.fromEntries(
    [
      'listCustomers',
      'getCustomer',
      'listPackages',
      'createPackage',
      'updatePackage',
      'listSubscriptions',
      'listPayments',
      'listComplaints',
      'getComplaint',
      'updateComplaintStatus',
      'listAudit',
    ].map(name => [
      name,
      Reflect.getMetadata(PATH_METADATA, AdminController.prototype[name]),
    ]),
  );
  assert.deepEqual(paths, {
    listCustomers: 'customers',
    getCustomer: 'customers/:id',
    listPackages: 'packages',
    createPackage: 'packages',
    updatePackage: 'packages/:id',
    listSubscriptions: 'subscriptions',
    listPayments: 'payments',
    listComplaints: 'complaints',
    getComplaint: 'complaints/:id',
    updateComplaintStatus: 'complaints/:id/status',
    listAudit: 'audit',
  });
});

test('admin lists return bounded cursor pages and omit sensitive customer fields', async () => {
  const customer = id => ({
    id,
    userId: `user-${id}`,
    accountNumber: `account-${id}`,
    name: `Customer ${id}`,
    status: 'ACTIVE',
    billingAddress: null,
    serviceAddress: null,
    connectionId: null,
    installationDate: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    user: { phone: '+923000000000', email: null },
    cnic: 'must-not-leak',
    routerDetails: { password: 'must-not-leak' },
  });
  const repository = {
    findCustomers: async () => [customer('a'), customer('b'), customer('c')],
  };
  const service = new AdminService(repository, {}, {});
  const page = await service.listCustomers({ limit: 2 });
  assert.equal(page.items.length, 2);
  assert.equal(page.hasMore, true);
  assert.equal(typeof page.nextCursor, 'string');
  assert.equal('cnic' in page.items[0], false);
  assert.equal('routerDetails' in page.items[0], false);
});

test('customer complaint alias and generic work-order status route are present', () => {
  assert.equal(
    Reflect.getMetadata(PATH_METADATA, ComplaintsController.prototype.my),
    'my',
  );
  assert.equal(
    Reflect.getMetadata(
      PATH_METADATA,
      WorkOrdersController.prototype.updateStatus,
    ),
    ':id/status',
  );
});

test('generic work-order status delegates to the frozen transition methods', async () => {
  const service = new WorkOrdersService({});
  const calls = [];
  service.acceptWorkOrder = async () => calls.push('accept');
  service.startWorkOrder = async () => calls.push('start');
  service.completeWorkOrder = async () => calls.push('complete');
  service.cancelWorkOrder = async () => calls.push('cancel');
  const actor = { sub: 'admin', role: Role.ADMIN };

  for (const status of [
    WorkOrderStatus.ACCEPTED,
    WorkOrderStatus.IN_PROGRESS,
    WorkOrderStatus.COMPLETED,
    WorkOrderStatus.CANCELLED,
  ]) {
    await service.updateWorkOrderStatus('id', status, undefined, actor);
  }
  assert.deepEqual(calls, ['accept', 'start', 'complete', 'cancel']);
});

test('foundation report exposes the stable five-field contract', async () => {
  const service = new ReportsService({
    getAnalyticsSnapshot: async () => ({
      customers: 10,
      subscriptions: 8,
      activeConnections: 7,
      openComplaints: 2,
      technicians: 3,
      invoices: [
        {
          status: 'PAID',
          _count: { _all: 4 },
          _sum: { amount: { toString: () => '12500' } },
        },
      ],
    }),
  });
  assert.deepEqual(JSON.parse(JSON.stringify(await service.getFoundation())), {
    customers: 10,
    subscriptions: 8,
    revenue: '12500',
    complaints: 2,
    technicians: 3,
  });
});

const { Reflector } = require('@nestjs/core');
const { RolesGuard } = require('../dist/common/guards/roles.guard.js');
const { ReportsController } = require('../dist/reports/reports.controller.js');
const {
  TechniciansController,
} = require('../dist/technicians/technicians.controller.js');
const {
  ComplaintsService,
} = require('../dist/complaints/complaints.service.js');
const {
  CursorPageQueryDto,
} = require('../dist/common/pagination/cursor-page-query.dto.js');
const {
  UpdateWorkOrderStatusDto,
} = require('../dist/work-orders/dto/work-order.dto.js');
const {
  createGlobalValidationPipe,
} = require('../dist/common/http/validation.js');
const {
  ResponseEnvelopeInterceptor,
} = require('../dist/common/http/response-envelope.interceptor.js');
const { firstValueFrom, of } = require('rxjs');

test('all added privileged handlers deny customers and allow admins', () => {
  const guard = new RolesGuard(new Reflector());
  for (const Controller of [
    AdminController,
    ReportsController,
    TechniciansController,
    WorkOrdersController,
  ]) {
    for (const name of Object.getOwnPropertyNames(Controller.prototype)) {
      if (
        name === 'constructor' ||
        (Controller === WorkOrdersController && name === 'getById')
      )
        continue;
      const context = role => ({
        getClass: () => Controller,
        getHandler: () => Controller.prototype[name],
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      });
      assert.equal(
        guard.canActivate(context(Role.CUSTOMER)),
        false,
        `${Controller.name}.${name}`,
      );
      assert.equal(guard.canActivate(context(Role.ADMIN)), true);
    }
  }
});

test('my complaints derives ownership from JWT and rejects non-customers before querying', async () => {
  const calls = [];
  const service = new ComplaintsService({
    findCustomerByUserId: async id => {
      calls.push(id);
      return { id: 'customer-id' };
    },
    findByCustomerId: async id => {
      calls.push(id);
      return [];
    },
  });
  await assert.rejects(
    service.getMyComplaints({ sub: 'admin', role: Role.ADMIN }),
    { status: 403 },
  );
  assert.deepEqual(calls, []);
  assert.deepEqual(
    await service.getMyComplaints({ sub: 'jwt-user', role: Role.CUSTOMER }),
    [],
  );
  assert.deepEqual(calls, ['jwt-user', 'customer-id']);
});

test('new query and status DTOs reject invalid input through the global validation pipe', async () => {
  const pipe = createGlobalValidationPipe();
  const query = value =>
    pipe.transform(value, { type: 'query', metatype: CursorPageQueryDto });
  assert.equal((await query({ limit: '25' })).limit, 25);
  for (const value of [
    { limit: '0' },
    { limit: '101' },
    { limit: '1.5' },
    { cursor: 'x'.repeat(2049) },
    { password: 'secret' },
  ]) {
    await assert.rejects(query(value), { status: 400 });
  }
  for (const status of ['ASSIGNED', 'INVALID', null]) {
    await assert.rejects(
      pipe.transform(
        { status },
        { type: 'body', metatype: UpdateWorkOrderStatusDto },
      ),
      { status: 400 },
    );
  }
  await assert.rejects(
    new AdminService({}, {}, {}).listCustomers({ cursor: 'invalid' }),
    { status: 400 },
  );
});

test('admin cursor pages serialize once into the shared envelope', async () => {
  const interceptor = new ResponseEnvelopeInterceptor({
    getRequestId: () => 'request-43',
  });
  const response = { statusCode: 200, getHeader: () => undefined };
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({}),
      getResponse: () => response,
    }),
  };
  const result = await firstValueFrom(
    interceptor.intercept(context, {
      handle: () =>
        of({ items: [{ id: 'a' }], nextCursor: 'opaque', hasMore: true }),
    }),
  );
  assert.deepEqual(result.data, [{ id: 'a' }]);
  assert.deepEqual(result.meta.pagination, {
    nextCursor: 'opaque',
    hasMore: true,
  });
  assert.equal(result.meta.requestId, 'request-43');
  assert.deepEqual(result.errors, []);
});
