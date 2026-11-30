require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ConflictException } = require('@nestjs/common');
const { Prisma, Role } = require('@prisma/client');
const {
  reopenInvoiceAfterRefund,
} = require('../dist/invoices/invoice-refund.js');
const { PaymentsService } = require('../dist/payments/payments.service.js');

const noSync = {
  sync: async () => 'no_account',
  syncInvoice: async () => 'no_account',
  syncPayment: async () => 'no_account',
};
const noNetwork = { setUserAccess: async () => undefined };

const invoiceId = '50000000-0000-4000-8000-000000000001';
const paymentId = '60000000-0000-4000-8000-000000000001';
const adminId = '10000000-0000-4000-8000-000000000003';
const admin = {
  sub: adminId,
  role: Role.ADMIN,
  phone: '+923001234567',
  tokenType: 'access',
  jti: 'jti',
};

function refundTx({ status = 'PAID', dueInMs = 86_400_000, otherPaid = 0 }) {
  const writes = [];
  return {
    writes,
    tx: {
      $queryRaw: async () => [],
      invoice: {
        findUniqueOrThrow: async () => ({
          status,
          dueAt: new Date(Date.now() + dueInMs),
        }),
        update: async args => writes.push(args),
      },
      payment: { count: async () => otherPaid },
    },
  };
}

test('a full refund reopens a PAID invoice as PENDING with an audit event', async () => {
  const { tx, writes } = refundTx({});
  const next = await reopenInvoiceAfterRefund(tx, {
    invoiceId,
    paymentId,
    actorId: adminId,
  });
  assert.equal(next, 'PENDING');
  assert.equal(writes[0].data.status, 'PENDING');
  assert.equal(writes[0].data.paidAt, null);
  assert.deepEqual(writes[0].data.events.create.metadata, {
    event: 'PAYMENT_REFUNDED',
    paymentId,
  });
  assert.equal(writes[0].data.events.create.actorId, adminId);
});

test('a refunded invoice past its due date reopens as OVERDUE', async () => {
  const { tx } = refundTx({ dueInMs: -1 });
  assert.equal(
    await reopenInvoiceAfterRefund(tx, { invoiceId, paymentId }),
    'OVERDUE',
  );
});

test('the invoice stays as-is when another payment covers it or it is not PAID', async () => {
  const covered = refundTx({ otherPaid: 1 });
  assert.equal(
    await reopenInvoiceAfterRefund(covered.tx, { invoiceId, paymentId }),
    null,
  );
  assert.equal(covered.writes.length, 0);
  const cancelled = refundTx({ status: 'CANCELLED' });
  assert.equal(
    await reopenInvoiceAfterRefund(cancelled.tx, { invoiceId, paymentId }),
    null,
  );
  assert.equal(cancelled.writes.length, 0);
});

test('manual refund is refused for provider-linked payments', async () => {
  let refundCalled = false;
  const repository = {
    findById: async () => ({
      id: paymentId,
      invoiceId,
      status: 'SUCCESS',
      amount: new Prisma.Decimal('2500.00'),
      externalReference: 'pi_123',
      attempts: [{ provider: 'stripe', providerReference: 'pi_123' }],
      customer: { userId: adminId },
    }),
    refund: async () => {
      refundCalled = true;
    },
  };
  await assert.rejects(
    new PaymentsService(repository, undefined, noSync).refundPayment(
      paymentId,
      {},
      admin,
    ),
    error =>
      error instanceof ConflictException &&
      /provider refund endpoint/.test(error.message),
  );
  assert.equal(refundCalled, false);
});
