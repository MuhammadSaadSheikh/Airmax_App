const { test } = require('node:test');
const assert = require('node:assert/strict');
const Stripe = require('stripe');
const { ConfigService } = require('@nestjs/config');
const {
  ExternalConfig,
} = require('../dist/integrations/external/external.config');
const {
  StripePaymentProvider,
} = require('../dist/integrations/external/stripe-payment.provider');
const {
  StorageService,
} = require('../dist/integrations/external/storage.service');
const {
  CommunicationService,
  ExternalOtpDeliveryProvider,
} = require('../dist/integrations/external/communication.service');
const {
  ExternalNotificationService,
} = require('../dist/integrations/external/notification.service');
const {
  WebhookService,
} = require('../dist/integrations/external/webhook.service');
const {
  ExternalPaymentService,
} = require('../dist/integrations/external/external-payment.service');
const {
  EmailOtpService,
} = require('../dist/integrations/external/email-otp.service');
const { Prisma } = require('@prisma/client');
const { randomUUID } = require('node:crypto');

const noSync = {
  sync: async () => 'no_account',
  syncInvoice: async () => 'no_account',
  syncPayment: async () => 'no_account',
};
const noNetwork = { setUserAccess: async () => undefined };
const configuration = values => new ExternalConfig(new ConfigService(values));
const stripeConfig = () =>
  configuration({
    PAYMENT_PROVIDER: 'stripe',
    PAYMENT_SECRET: 'sk_test_fake',
    PAYMENT_WEBHOOK_SECRET: 'whsec_fake',
    PAYMENT_CURRENCY: 'pkr',
  });
test('provider configuration rejects unsupported providers, missing credentials and partial AWS credentials', () => {
  assert.throws(() => configuration({ PAYMENT_PROVIDER: 'unknown' }));
  assert.throws(() => configuration({ OTP_PROVIDER: 'twilio' }));
  assert.throws(() => configuration({ AWS_ACCESS_KEY: 'x' }));
  assert.doesNotThrow(() => configuration({}));
});
test('Stripe verifies raw signatures, timestamp tolerance and maps success', () => {
  const provider = new StripePaymentProvider(stripeConfig());
  const sdk = new Stripe('sk_test_fake');
  const payload = JSON.stringify({
    id: 'evt_test',
    type: 'payment_intent.succeeded',
    data: {
      object: {
        id: 'pi_test',
        amount: 1000,
        currency: 'pkr',
        status: 'succeeded',
        metadata: { airmaxPaymentId: 'payment' },
      },
    },
  });
  const signature = sdk.webhooks.generateTestHeaderString({
    payload,
    secret: 'whsec_fake',
  });
  assert.equal(
    provider.handleWebhook(Buffer.from(payload), signature).payment.state,
    'SUCCESS',
  );
  assert.throws(() =>
    provider.handleWebhook(Buffer.from(payload + ' '), signature),
  );
  assert.throws(() =>
    provider.handleWebhook(
      Buffer.from(payload),
      sdk.webhooks.generateTestHeaderString({
        payload,
        secret: 'whsec_fake',
        timestamp: Math.floor(Date.now() / 1000) - 1000,
      }),
    ),
  );
  assert.throws(() => provider.handleWebhook(Buffer.from(payload), 'invalid'));
});
test('Stripe create and refund use stable provider idempotency keys', async () => {
  const provider = new StripePaymentProvider(stripeConfig());
  let createOptions, refundOptions;
  provider.stripe = {
    paymentIntents: {
      create: async (input, options) => {
        createOptions = options;
        return { ...input, id: 'pi_test', status: 'requires_payment_method' };
      },
    },
    refunds: {
      create: async (_, options) => {
        refundOptions = options;
      },
    },
  };
  const result = await provider.createPayment({
    paymentId: 'p',
    amount: 1000,
    currency: 'pkr',
    idempotencyKey: 'key',
  });
  assert.equal(result.state, 'PENDING');
  assert.equal(createOptions.idempotencyKey, 'key');
  await provider.refundPayment('pi_test', 'refund-key');
  assert.equal(refundOptions.idempotencyKey, 'refund-key');
  await assert.rejects(
    provider.createPayment({ amount: 1.5 }),
    /Invalid payment amount/,
  );
});
test('disabled payment provider fails closed', async () => {
  await assert.rejects(
    new StripePaymentProvider(configuration({})).verifyPayment('pi_test'),
    /temporarily unavailable/,
  );
});
test('storage validates bytes, size and owner-scoped download/delete keys', async () => {
  const calls = [];
  const storage = new StorageService({
    upload: async (...args) => calls.push(args),
    downloadUrl: async () => 'signed',
    delete: async () => {},
  });
  const result = await storage.upload(
    'owner',
    'documents',
    Buffer.from('%PDF-test'),
    'application/pdf',
  );
  assert.equal(calls.length, 1);
  assert.equal(await storage.downloadUrl('owner', result.key), 'signed');
  await assert.rejects(storage.downloadUrl('other', result.key));
  await assert.rejects(storage.delete('owner', 'owner/../secret'));
  await assert.rejects(
    storage.upload('owner', 'documents', Buffer.from('fake'), 'image/png'),
  );
  await assert.rejects(
    storage.upload(
      'owner',
      'reports',
      Buffer.alloc(10 * 1024 * 1024 + 1),
      'application/pdf',
    ),
  );
  await assert.rejects(
    storage.upload('owner', 'documents', Buffer.from('<svg>'), 'image/svg+xml'),
  );
});
test('communication templates and SMS/email OTP delivery route through adapters', async () => {
  const calls = [];
  const email = { send: async (...args) => calls.push(args) };
  const sms = {
    send: async (...args) => calls.push(args),
    deliver: async (...args) => calls.push(args),
  };
  const comms = new CommunicationService(email, sms);
  await comms.send('email', 'a@example.com', 'invoice', {
    reference: 'INV-1',
    amount: '100 PKR',
  });
  assert.match(calls[0][2], /INV-1/);
  await assert.rejects(
    comms.send('sms', '+923001234567', 'payment_reminder', {}),
  );
  const otp = new ExternalOtpDeliveryProvider(sms, email, {
    get: () => 'twilio',
  });
  await otp.send('+923001234567', '123456');
  assert.equal(calls[1][2], true);
  await otp.sendEmail('a@example.com', '654321');
  assert.match(calls[2][2], /654321/);
});
test('email OTP hashes challenges, removes failed deliveries and honors cooldown', async () => {
  const writes = [],
    deleted = [];
  const redis = {
    set: async (...args) => {
      writes.push(args);
      return 'OK';
    },
    del: async key => deleted.push(key),
  };
  const service = new EmailOtpService(
    redis,
    configuration({ OTP_PEPPER: 'a'.repeat(32) }),
    {
      sendEmail: async () => {
        throw new Error('delivery');
      },
    },
  );
  await assert.rejects(service.request('a@example.com'), /delivery/);
  const challenge = JSON.parse(writes[1][1]);
  assert.equal(challenge.hash.length, 64);
  assert.equal(challenge.attempts, 0);
  assert.equal(writes[1][3], 300);
  assert.equal(deleted.length, 1);
  redis.set = async () => null;
  await assert.rejects(service.request('a@example.com'), /cooldown/);
});
test('notification persists before push and rejects event identity conflicts', async () => {
  const event = {
    id: randomUUID(),
    userId: randomUUID(),
    kind: 'billing',
    title: 'Invoice',
    message: 'Ready',
  };
  const order = [];
  const prisma = {
    notification: {
      upsert: async () => {
        order.push('persist');
        return event;
      },
    },
  };
  const service = new ExternalNotificationService(prisma, {
    send: async () => order.push('push'),
  });
  await service.publish(event);
  assert.deepEqual(order, ['persist', 'push']);
  prisma.notification.upsert = async () => ({ ...event, userId: 'other' });
  await assert.rejects(service.publish(event), /identity conflict/);
});
test('webhooks reject missing raw body and mismatched provider verification', async () => {
  const event = {
    id: 'evt_test',
    type: 'payment_intent.succeeded',
    payment: { reference: 'pi_test', amount: 1000, currency: 'pkr' },
  };
  const service = new WebhookService({}, stripeConfig(), {
    handleWebhook: () => event,
    verifyPayment: async () => ({ ...event.payment, amount: 2000 }),
  });
  await assert.rejects(service.process(undefined, 'signature'));
  await assert.rejects(
    service.process(Buffer.from('{}'), 'signature'),
    /mismatch/,
  );
});
function webhookFixture() {
  const state = {
    receipts: new Map(),
    payment: {
      id: randomUUID(),
      invoiceId: randomUUID(),
      customerId: randomUUID(),
      amount: new Prisma.Decimal('10'),
      status: 'PENDING',
      externalReference: 'pi_test',
      invoice: { status: 'PENDING', subscriptionId: randomUUID() },
      attempts: [{ provider: 'stripe', providerReference: 'pi_test' }],
    },
    updates: [],
    notices: [],
  };
  const tx = {
    $queryRaw: async () => [],
    $executeRaw: async () => 1,
    externalWebhookEvent: {
      findUnique: async ({ where }) => state.receipts.get(where.id),
      create: async ({ data }) => state.receipts.set(data.id, data),
    },
    payment: {
      findUnique: async () => state.payment,
      findUniqueOrThrow: async () => state.payment,
      update: async ({ data }) => {
        Object.assign(state.payment, data);
        state.updates.push('payment');
      },
      count: async () => 0,
    },
    paymentAttempt: { create: async () => state.updates.push('attempt') },
    invoice: {
      findUniqueOrThrow: async () => ({
        status: state.payment.invoice.status,
        dueAt: new Date(Date.now() + 86_400_000),
      }),
      update: async ({ data }) => {
        state.payment.invoice.status = data.status;
        state.updates.push('invoice');
      },
    },
    subscription: {
      findUniqueOrThrow: async () => ({
        id: state.payment.invoice.subscriptionId,
        customerId: state.payment.customerId,
        status: 'PENDING',
        startsAt: new Date(0),
        endsAt: null,
      }),
      update: async () => state.updates.push('subscription'),
    },
  };
  const payment = {
    reference: 'pi_test',
    paymentId: state.payment.id,
    amount: 1000,
    currency: 'pkr',
    state: 'SUCCESS',
  };
  const provider = {
    handleWebhook: () => ({
      id: 'evt_test',
      type: 'payment_intent.succeeded',
      payment,
    }),
    verifyPayment: async () => payment,
  };
  return {
    state,
    provider,
    service: new WebhookService(
      { $transaction: async callback => callback(tx) },
      stripeConfig(),
      provider,
      {
        notifyCustomerSafely: async (customerId, notice) => {
          state.notices.push({ customerId, title: notice.title });
        },
      },
      noSync,
    ),
  };
}
test('webhook success updates invoice and subscription exactly once on replay', async () => {
  const { service, state } = webhookFixture();
  assert.equal(
    (await service.process(Buffer.from('{}'), 'signed')).outcome,
    'applied',
  );
  assert.deepEqual(state.notices, [
    { customerId: state.payment.customerId, title: 'Payment received' },
  ]);
  assert.deepEqual(state.updates, [
    'payment',
    'attempt',
    'invoice',
    'subscription',
  ]);
  assert.equal(
    (await service.process(Buffer.from('{}'), 'signed')).outcome,
    'duplicate',
  );
  assert.equal(state.updates.length, 4);
});
test('webhooks reject amount mismatch before mutation', async () => {
  const { service, state } = webhookFixture();
  state.payment.amount = new Prisma.Decimal('20');
  await assert.rejects(
    service.process(Buffer.from('{}'), 'signed'),
    /amount or currency/,
  );
  assert.equal(state.updates.length, 0);
  assert.equal(state.receipts.size, 0);
});
test('payment integration rejects paid records without calling provider', async () => {
  let called = false;
  const service = new ExternalPaymentService(
    { payment: { findUnique: async () => ({ status: 'SUCCESS' }) } },
    stripeConfig(),
    {
      createPayment: async () => {
        called = true;
      },
    },
  );
  await assert.rejects(service.createPayment('id'), /not payable/);
  assert.equal(called, false);
});

test('S3 adapter sends encrypted uploads and bounded signed downloads', async () => {
  const {
    S3StorageProvider,
  } = require('../dist/integrations/external/storage.service');
  const provider = new S3StorageProvider(
    configuration({
      STORAGE_PROVIDER: 's3',
      AWS_REGION: 'us-east-1',
      AWS_BUCKET: 'airmax-test',
      AWS_ACCESS_KEY: 'test',
      AWS_SECRET_KEY: 'test',
    }),
  );
  const calls = [];
  provider.client.send = async command => calls.push(command.input);
  await provider.upload(
    'owner/documents/file.pdf',
    Buffer.from('%PDF-test'),
    'application/pdf',
  );
  assert.equal(calls[0].ServerSideEncryption, 'AES256');
  assert.equal(calls[0].ACL, undefined);
  const signed = new URL(
    await provider.downloadUrl('owner/documents/file.pdf'),
  );
  assert.equal(signed.searchParams.get('X-Amz-Expires'), '300');
  assert.equal(
    signed.searchParams.get('response-content-disposition'),
    'attachment',
  );
  await provider.delete('owner/documents/file.pdf');
  assert.equal(calls[1].Key, 'owner/documents/file.pdf');
});

test('Twilio, Resend and OneSignal send authenticated requests and sanitize failures', async () => {
  const {
    TwilioSmsProvider,
    ResendEmailProvider,
  } = require('../dist/integrations/external/communication.service');
  const {
    OneSignalPushProvider,
  } = require('../dist/integrations/external/notification.service');
  const config = configuration({
    OTP_PROVIDER: 'twilio',
    OTP_API_KEY: 'otp-secret',
    TWILIO_API_KEY_SID: 'SKtest',
    TWILIO_ACCOUNT_SID: 'ACtest',
    SMS_FROM: '+12345678900',
    EMAIL_PROVIDER: 'resend',
    EMAIL_API_KEY: 'email-secret',
    EMAIL_FROM: 'test@example.com',
    PUSH_PROVIDER: 'onesignal',
    PUSH_API_KEY: 'push-secret',
    ONESIGNAL_APP_ID: 'app-test',
  });
  const previous = global.fetch,
    calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true };
  };
  try {
    await new TwilioSmsProvider(config).deliver('+923001234567', 'code', true);
    assert.equal(
      calls[0].init.headers.Authorization,
      `Basic ${Buffer.from('SKtest:otp-secret').toString('base64')}`,
    );
    await new ResendEmailProvider(config).send(
      'a@example.com',
      'Invoice',
      'Ready',
      'email-id',
    );
    assert.equal(calls[1].init.headers['Idempotency-Key'], 'email-id');
    await new OneSignalPushProvider(config).send(
      'user',
      'Title',
      'Message',
      randomUUID(),
    );
    assert.deepEqual(
      JSON.parse(calls[2].init.body).include_aliases.external_id,
      ['user'],
    );
    global.fetch = async () => {
      throw new Error('email-secret');
    };
    await assert.rejects(
      new ResendEmailProvider(config).send('a@example.com', 't', 'm'),
      error =>
        !error.message.includes('email-secret') && error.getStatus() === 503,
    );
  } finally {
    global.fetch = previous;
  }
});

test('webhook records refund history and does not regress refunded state', async () => {
  const { state, service, provider } = webhookFixture();
  await service.process(Buffer.from('{}'), 'signed');
  const event = provider.handleWebhook();
  provider.handleWebhook = () => ({
    ...event,
    id: 'evt_refund',
    type: 'charge.refunded',
    payment: { ...event.payment, state: 'REFUNDED' },
  });
  assert.equal(
    (await service.process(Buffer.from('{}'), 'signed')).outcome,
    'applied',
  );
  assert.equal(state.payment.status, 'REFUNDED');
  assert.equal(state.updates.filter(value => value === 'attempt').length, 2);
  // A fully refunded invoice is owed again.
  assert.equal(state.payment.invoice.status, 'PENDING');
  provider.handleWebhook = () => ({ ...event, id: 'evt_late' });
  assert.equal(
    (await service.process(Buffer.from('{}'), 'signed')).outcome,
    'ignored',
  );
  assert.equal(state.payment.status, 'REFUNDED');
});

test('email OTP verification uses atomic Redis verification and rejects invalid challenges', async () => {
  let command;
  const service = new EmailOtpService(
    {
      eval: async (...args) => {
        command = args;
        return 1;
      },
    },
    configuration({ OTP_PEPPER: 'a'.repeat(32) }),
    {},
  );
  await service.verify('a@example.com', randomUUID(), '123456');
  assert.equal(command[1], 1);
  assert.equal(command[3].length, 64);
  const rejected = new EmailOtpService(
    { eval: async () => 0 },
    configuration({ OTP_PEPPER: 'a'.repeat(32) }),
    {},
  );
  await assert.rejects(
    rejected.verify('a@example.com', randomUUID(), '123456'),
    /Invalid or expired/,
  );
});

test('external module resolves providers and controllers with disabled configuration', async () => {
  const { Module, Global } = require('@nestjs/common');
  const { NestFactory } = require('@nestjs/core');
  const { ConfigModule } = require('@nestjs/config');
  const { JwtModule } = require('@nestjs/jwt');
  const { ThrottlerModule } = require('@nestjs/throttler');
  const { PrismaService } = require('../dist/prisma/prisma.service');
  const { RedisService } = require('../dist/redis/redis.service');
  const {
    UserStatusService,
  } = require('../dist/common/security/user-status.service');
  const {
    ExternalModule,
  } = require('../dist/integrations/external/external.module');
  const {
    NotificationsModule,
  } = require('../dist/notifications/notifications.module');
  const {
    NotificationsService,
  } = require('../dist/notifications/notifications.service');
  class Infrastructure {}
  Global()(Infrastructure);
  Module({
    providers: [
      { provide: PrismaService, useValue: {} },
      { provide: RedisService, useValue: {} },
      { provide: UserStatusService, useValue: {} },
    ],
    exports: [PrismaService, RedisService, UserStatusService],
  })(Infrastructure);
  class Root {}
  Module({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [
          () => ({
            JWT_SECRET: 'a'.repeat(32),
            JWT_REFRESH_SECRET: 'b'.repeat(32),
            JWT_ISSUER: 'airmax',
            JWT_AUDIENCE: 'airmax',
            OTP_PEPPER: 'c'.repeat(32),
            PAYMENT_PROVIDER: 'disabled',
            OTP_PROVIDER: 'disabled',
            SMS_PROVIDER: 'disabled',
            EMAIL_PROVIDER: 'disabled',
            PUSH_PROVIDER: 'disabled',
            STORAGE_PROVIDER: 'disabled',
          }),
        ],
      }),
      JwtModule.register({ global: true }),
      ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
      Infrastructure,
      ExternalModule,
      // WebhookService notifies customers; this also proves the global
      // NotificationsModule <-> ExternalModule wiring resolves.
      NotificationsModule,
    ],
  })(Root);
  const app = await NestFactory.create(Root, {
    logger: false,
    abortOnError: false,
    bodyParser: false,
    rawBody: true,
  });
  try {
    app.useBodyParser('json', { limit: 1048576 });
    await app.init();
    assert.ok(app.get(ExternalPaymentService));
    assert.ok(app.get(EmailOtpService));
    assert.ok(app.get(NotificationsService));
    assert.ok(app.get(WebhookService));
  } finally {
    await app.close();
  }
});
