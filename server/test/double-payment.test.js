require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  ExternalPaymentService,
} = require('../dist/integrations/external/external-payment.service.js');
const {
  ExternalConfig,
} = require('../dist/integrations/external/external.config.js');
const {
  ExternalOtpDeliveryProvider,
} = require('../dist/integrations/external/communication.service.js');

function checkoutService({ checkout, state }) {
  const writes = [];
  const prisma = {
    payment: { findFirst: async () => checkout },
    $transaction: async work =>
      work({
        payment: {
          updateMany: async args => {
            writes.push(['payment', args]);
            return { count: 1 };
          },
        },
        paymentAttempt: {
          create: async args => writes.push(['attempt', args]),
        },
      }),
  };
  const cancelled = [];
  const provider = {
    cancelPayment: async reference => {
      cancelled.push(reference);
      return { state };
    },
  };
  return {
    service: new ExternalPaymentService(prisma, {}, provider),
    writes,
    cancelled,
  };
}

test('no open checkout: the office payment proceeds untouched', async () => {
  const { service, writes, cancelled } = checkoutService({ checkout: null });
  await service.releaseCheckout('invoice');
  assert.deepEqual([writes, cancelled], [[], []]);
});

test('an open checkout is cancelled at Stripe, then closed as FAILED', async () => {
  const { service, writes, cancelled } = checkoutService({
    checkout: { id: 'p1', externalReference: 'pi_1' },
    state: 'FAILED',
  });
  await service.releaseCheckout('invoice');
  assert.deepEqual(cancelled, ['pi_1']);
  assert.equal(writes[0][1].data.status, 'FAILED');
  assert.equal(writes[0][1].where.status, 'PENDING');
  assert.equal(writes[1][1].data.metadata.event, 'CHECKOUT_SUPERSEDED');
});

test('a checkout that never reached Stripe is closed without a provider call', async () => {
  const { service, writes, cancelled } = checkoutService({
    checkout: { id: 'p1', externalReference: null },
  });
  await service.releaseCheckout('invoice');
  assert.deepEqual(cancelled, []);
  assert.equal(writes[0][1].data.status, 'FAILED');
});

test('a card payment that is processing or succeeded is never cancelled', async () => {
  for (const [state, message] of [
    ['PENDING', /completing a card payment/],
    ['SUCCESS', /just paid by card/],
  ]) {
    const { service, writes } = checkoutService({
      checkout: { id: 'p1', externalReference: 'pi_1' },
      state,
    });
    await assert.rejects(service.releaseCheckout('invoice'), {
      status: 409,
      message,
    });
    assert.deepEqual(writes, []);
  }
});

function config(values) {
  return new ExternalConfig({ get: key => values[key] });
}

test('development-only settings are refused in production', () => {
  assert.throws(
    () => config({ NODE_ENV: 'production', OTP_PROVIDER: 'console' }),
    /not allowed in production/,
  );
  assert.throws(
    () =>
      config({
        NODE_ENV: 'production',
        PAYMENT_API_BASE_URL: 'http://localhost:12111',
      }),
    /not allowed in production/,
  );
  assert.throws(
    () =>
      config({
        PAYMENT_API_BASE_URL: 'http://api.example.com',
      }).stripeApiOverride(),
    /localhost/,
  );
  assert.deepEqual(
    config({
      PAYMENT_API_BASE_URL: 'http://localhost:12111',
    }).stripeApiOverride(),
    { host: 'localhost', port: 12111, protocol: 'http' },
  );
  assert.deepEqual(config({}).stripeApiOverride(), {});
});

test('console OTP writes the code to the log instead of sending it', async () => {
  const sent = [];
  const otp = new ExternalOtpDeliveryProvider(
    { deliver: async (...args) => sent.push(args) },
    { send: async (...args) => sent.push(args) },
    config({ OTP_PROVIDER: 'console' }),
  );
  await otp.send('+923001234567', '123456');
  await otp.sendEmail('a@example.com', '654321');
  assert.deepEqual(sent, []);
});
