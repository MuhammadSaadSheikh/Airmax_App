require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Reflector } = require('@nestjs/core');
const { lastValueFrom, of, throwError } = require('rxjs');
const {
  AUDIT_KEY,
  AuditInterceptor,
  auditChanges,
} = require('../dist/common/audit/audit.js');
const {
  CustomersController,
} = require('../dist/customers/customers.controller.js');
const {
  InvoicesController,
} = require('../dist/invoices/invoices.controller.js');
const {
  PaymentsController,
} = require('../dist/payments/payments.controller.js');
const {
  PackagesController,
} = require('../dist/packages/packages.controller.js');
const {
  ComplaintsController,
} = require('../dist/complaints/complaints.controller.js');
const {
  WorkOrdersController,
} = require('../dist/work-orders/work-orders.controller.js');
const { AdminController } = require('../dist/admin/admin.controller.js');
const { AdminService } = require('../dist/admin/admin.service.js');

const adminId = '10000000-0000-4000-8000-000000000003';
const entityId = '20000000-0000-4000-8000-000000000001';

function harness({ failWrite = false } = {}) {
  const writes = [];
  const prisma = {
    auditLog: {
      create: async ({ data }) => {
        if (failWrite) throw new Error('db down');
        writes.push(data);
        return data;
      },
    },
  };
  const interceptor = new AuditInterceptor(new Reflector(), prisma, {
    getRequestId: () => 'req-42',
  });
  return { interceptor, writes };
}

const contextFor = (Class, handler, request) => ({
  getHandler: () => Class.prototype[handler],
  getClass: () => Class,
  switchToHttp: () => ({ getRequest: () => request }),
});

test('every privileged mutation declares an audit action', () => {
  const audited = [
    [CustomersController, 'create'],
    [CustomersController, 'changeStatus'],
    [CustomersController, 'update'],
    [PackagesController, 'create'],
    [PackagesController, 'deactivate'],
    [InvoicesController, 'create'],
    [InvoicesController, 'cancel'],
    [InvoicesController, 'updateStatus'],
    [PaymentsController, 'create'],
    [PaymentsController, 'confirm'],
    [PaymentsController, 'refund'],
    [ComplaintsController, 'updateStatus'],
    [ComplaintsController, 'assignTechnician'],
    [WorkOrdersController, 'complete'],
    [AdminController, 'createPackage'],
    [AdminController, 'updateComplaintStatus'],
  ];
  for (const [Class, handler] of audited) {
    assert.ok(
      Reflect.getMetadata(AUDIT_KEY, Class.prototype[handler]),
      `${Class.name}.${handler} is not audited`,
    );
  }
  assert.equal(
    Reflect.getMetadata(AUDIT_KEY, CustomersController.prototype.getById),
    undefined,
  );
});

test('a successful mutation writes one audit row with actor, entity and request id', async () => {
  const { interceptor, writes } = harness();
  const request = {
    user: { sub: adminId },
    params: { id: entityId },
    body: { status: 'SUSPENDED' },
    method: 'PATCH',
    route: { path: '/api/v1/customers/:id/status' },
  };
  const result = await lastValueFrom(
    interceptor.intercept(
      contextFor(CustomersController, 'changeStatus', request),
      { handle: () => of({ id: entityId, status: 'SUSPENDED' }) },
    ),
  );
  assert.equal(result.status, 'SUSPENDED');
  assert.deepEqual(writes, [
    {
      actorId: adminId,
      action: 'CUSTOMER_SUSPENDED',
      entityType: 'CUSTOMER',
      entityId,
      requestId: 'req-42',
      metadata: {
        route: 'PATCH /api/v1/customers/:id/status',
        changes: { status: 'SUSPENDED' },
      },
    },
  ]);
});

test('create routes take the entity id from the response; failures write nothing', async () => {
  const { interceptor, writes } = harness();
  const request = {
    user: { sub: adminId },
    params: {},
    body: { name: 'Air 50' },
  };
  await lastValueFrom(
    interceptor.intercept(contextFor(PackagesController, 'create', request), {
      handle: () => of({ id: entityId }),
    }),
  );
  assert.equal(writes[0].action, 'PACKAGE_CREATED');
  assert.equal(writes[0].entityId, entityId);

  await assert.rejects(
    lastValueFrom(
      interceptor.intercept(contextFor(PackagesController, 'create', request), {
        handle: () => throwError(() => new Error('conflict')),
      }),
    ),
  );
  assert.equal(writes.length, 1);
});

test('a failed audit write is logged but does not fail the committed change', async () => {
  const { interceptor } = harness({ failWrite: true });
  const result = await lastValueFrom(
    interceptor.intercept(
      contextFor(InvoicesController, 'cancel', {
        user: { sub: adminId },
        params: { id: entityId },
        body: {},
      }),
      { handle: () => of({ id: entityId }) },
    ),
  );
  assert.equal(result.id, entityId);
});

test('audit metadata redacts credentials and identity numbers and drops objects', () => {
  assert.deepEqual(
    auditChanges({
      name: 'Customer',
      cnic: '35202-1234567-1',
      password: 'secret',
      refreshToken: 'x',
      amount: 2500,
      nested: { a: 1 },
      note: 'n'.repeat(250),
    }),
    {
      name: 'Customer',
      cnic: '[redacted]',
      password: '[redacted]',
      refreshToken: '[redacted]',
      amount: 2500,
      note: `${'n'.repeat(200)}…`,
    },
  );
  assert.deepEqual(auditChanges(undefined), {});
});

test('admin audit queries are newest first and filterable', async () => {
  const calls = [];
  const repository = {
    findAudit: async (page, filters) => {
      calls.push({ page, filters });
      return [];
    },
  };
  const service = new AdminService(repository, {}, {});
  await service.listAudit({
    entityType: 'CUSTOMER',
    action: 'CUSTOMER_UPDATED',
  });
  await service.recentAudit();
  await service.entityAudit('INVOICE', entityId);
  assert.deepEqual(calls[0].filters, {
    entityType: 'CUSTOMER',
    entityId: undefined,
    actorId: undefined,
    action: 'CUSTOMER_UPDATED',
  });
  assert.equal(calls[1].page.take, 20);
  assert.deepEqual(calls[2].filters, { entityType: 'INVOICE', entityId });
});
