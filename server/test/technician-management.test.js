require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ConflictException, NotFoundException } = require('@nestjs/common');
const { Prisma, Role } = require('@prisma/client');
const { ROLES_KEY } = require('../dist/common/decorators/roles.decorator.js');
const { AUDIT_KEY } = require('../dist/common/audit/audit.js');
const {
  createGlobalValidationPipe,
} = require('../dist/common/http/validation.js');
const {
  TechniciansController,
} = require('../dist/technicians/technicians.controller.js');
const {
  TechniciansService,
} = require('../dist/technicians/technicians.service.js');
const {
  CreateTechnicianDto,
} = require('../dist/technicians/dto/technician.dto.js');

const record = data => ({
  id: 't-1',
  employeeNumber: 'EMP-1',
  name: 'Ali Ahmed',
  phone: '+923001234567',
  serviceAreaId: null,
  status: 'AVAILABLE',
  serviceArea: null,
  skills: [],
  _count: { assignments: 0, workOrders: 0 },
  createdAt: new Date(),
  updatedAt: new Date(),
  ...data,
});

const prismaError = code =>
  new Prisma.PrismaClientKnownRequestError('conflict', {
    code,
    clientVersion: 'test',
  });

test('technician create and edit are admin-only and audited', () => {
  assert.deepEqual(Reflect.getMetadata(ROLES_KEY, TechniciansController), [
    Role.ADMIN,
  ]);
  for (const handler of ['create', 'update']) {
    assert.ok(
      Reflect.getMetadata(AUDIT_KEY, TechniciansController.prototype[handler]),
    );
  }
});

test('create validates input and maps duplicates to a conflict', async () => {
  const pipe = createGlobalValidationPipe();
  await assert.rejects(
    pipe.transform(
      { employeeNumber: 'E1', name: 'A', phone: '123' },
      { type: 'body', metatype: CreateTechnicianDto },
    ),
  );
  const created = [];
  const service = new TechniciansService({
    create: async data => {
      if (data.employeeNumber === 'DUP') throw prismaError('P2002');
      created.push(data);
      return record(data);
    },
  });
  const technician = await service.createTechnician({
    employeeNumber: 'EMP-1',
    name: 'Ali Ahmed',
    phone: '+923001234567',
  });
  assert.equal(technician.name, 'Ali Ahmed');
  assert.equal(created.length, 1);
  await assert.rejects(
    service.createTechnician({
      employeeNumber: 'DUP',
      name: 'X Y',
      phone: '+923001234568',
    }),
    ConflictException,
  );
});

test('update edits an existing technician and rejects unknown ones or areas', async () => {
  const updates = [];
  const service = new TechniciansService({
    findById: async id => (id === 't-1' ? record({}) : null),
    update: async (id, data) => {
      if (data.serviceAreaId === 'missing') throw prismaError('P2003');
      updates.push(data);
      return record(data);
    },
  });
  const updated = await service.updateTechnician('t-1', { name: 'Ali Raza' });
  assert.equal(updated.name, 'Ali Raza');
  await assert.rejects(service.updateTechnician('t-9', {}), NotFoundException);
  await assert.rejects(
    service.updateTechnician('t-1', { serviceAreaId: 'missing' }),
    NotFoundException,
  );
});

test('service areas list with technician counts and reject duplicates', async () => {
  const service = new TechniciansService({
    findServiceAreas: async () => [
      {
        id: 'a1',
        city: 'Karachi',
        name: 'East',
        active: true,
        _count: { technicians: 2 },
      },
    ],
    createServiceArea: async data => {
      if (data.name === 'East') throw prismaError('P2002');
      return { id: 'a2', ...data, active: true, _count: { technicians: 0 } };
    },
    updateServiceArea: async () => {
      throw prismaError('P2025');
    },
  });
  assert.deepEqual(await service.listServiceAreas(), [
    {
      id: 'a1',
      city: 'Karachi',
      name: 'East',
      active: true,
      technicianCount: 2,
    },
  ]);
  assert.equal(
    (await service.createServiceArea({ city: 'Lahore', name: 'Gulberg' }))
      .technicianCount,
    0,
  );
  await assert.rejects(
    service.createServiceArea({ city: 'Karachi', name: 'East' }),
    ConflictException,
  );
  await assert.rejects(
    service.updateServiceArea('missing', { active: false }),
    NotFoundException,
  );
});

test('admin customer list passes the search term to the repository', async () => {
  const { AdminService } = require('../dist/admin/admin.service.js');
  const calls = [];
  const service = new AdminService(
    { findCustomers: async (page, search) => (calls.push(search), []) },
    {},
    {},
  );
  await service.listCustomers({ search: 'AMX-10' });
  await service.listCustomers({});
  assert.deepEqual(calls, ['AMX-10', undefined]);
});
