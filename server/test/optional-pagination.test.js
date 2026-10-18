require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Prisma, Role } = require('@prisma/client');
const {
  optionalPage,
  pageArgs,
} = require('../dist/common/pagination/optional-page.js');
const {
  encodeCursor,
} = require('../dist/common/pagination/cursor-pagination.js');
const { InvoicesService } = require('../dist/invoices/invoices.service.js');

test('lists stay full arrays unless the caller asks for a page', () => {
  assert.equal(optionalPage({}), null);
  assert.equal(optionalPage(undefined), null);
  assert.deepEqual(optionalPage({ limit: 10 }), {
    take: 11,
    cursorId: undefined,
  });
  const cursor = encodeCursor('invoice-9');
  assert.deepEqual(optionalPage({ cursor }), {
    take: 26,
    cursorId: 'invoice-9',
  });
  assert.throws(() => optionalPage({ limit: 500 }), /limit must be/);
  assert.deepEqual(pageArgs(null), {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  assert.deepEqual(pageArgs({ take: 3, cursorId: 'x' }), {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 3,
    cursor: { id: 'x' },
    skip: 1,
  });
});

function invoice(id) {
  return {
    id,
    number: `INV-${id}`,
    customerId: 'customer-1',
    subscriptionId: 'sub-1',
    amount: new Prisma.Decimal('2500.00'),
    billingPeriod: 'MONTHLY',
    periodStart: new Date(),
    periodEnd: new Date(),
    dueAt: new Date(),
    status: 'PENDING',
    customerNameSnapshot: 'Customer',
    customerPhoneSnapshot: null,
    packageNameSnapshot: 'Air',
    packageSpeedSnapshot: 25,
    paidAt: null,
    cancelledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    customer: { userId: 'user-1' },
    events: [],
  };
}

test('customer invoices return a cursor page when limit is given', async () => {
  const calls = [];
  const service = new InvoicesService({
    findCustomer: async () => ({ id: 'customer-1', userId: 'user-1' }),
    findByCustomerId: async (_id, page) => {
      calls.push(page);
      return ['a', 'b', 'c'].map(invoice);
    },
  });
  const owner = { sub: 'user-1', role: Role.CUSTOMER };
  const all = await service.getCustomerInvoices('customer-1', owner);
  assert.ok(Array.isArray(all));
  assert.equal(all.length, 3);
  const page = await service.getCustomerInvoices('customer-1', owner, {
    limit: 2,
  });
  assert.equal(page.items.length, 2);
  assert.equal(page.hasMore, true);
  assert.equal(page.nextCursor, encodeCursor('b'));
  assert.deepEqual(calls, [null, { take: 3, cursorId: undefined }]);
});
