require('reflect-metadata');

const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const { generateKeyPairSync, createVerify } = require('node:crypto');
const {
  ExternalConfig,
} = require('../dist/integrations/external/external.config.js');
const {
  FcmPushProvider,
} = require('../dist/integrations/external/fcm-push.provider.js');
const {
  PushDevicesService,
  MAX_DEVICES_PER_USER,
} = require('../dist/notifications/push-devices.service.js');
const {
  NotificationsService,
} = require('../dist/notifications/notifications.service.js');

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const fcmEnv = {
  PUSH_PROVIDER: 'fcm',
  FCM_PROJECT_ID: 'airmax-test',
  FCM_CLIENT_EMAIL: 'push@airmax-test.iam.gserviceaccount.com',
  // As it appears in an env file: one line with literal \n sequences.
  FCM_PRIVATE_KEY: pem.replace(/\n/g, '\\n'),
};
const config = values => new ExternalConfig({ get: key => values[key] });
const eventId = '50000000-0000-4000-8000-000000000001';

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

/** Google stand-in: token exchange, then a canned answer per device token. */
function fakeGoogle(answers) {
  const calls = { token: [], send: [] };
  global.fetch = async (url, init) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      const assertion = new URLSearchParams(init.body).get('assertion');
      calls.token.push(assertion);
      return Response.json({ access_token: 'ya29.test', expires_in: 3600 });
    }
    const body = JSON.parse(init.body);
    calls.send.push({ url, init, body });
    const answer = answers[body.message.token];
    if (answer === 'gone')
      return Response.json(
        {
          error: {
            status: 'NOT_FOUND',
            details: [{ errorCode: 'UNREGISTERED' }],
          },
        },
        { status: 404 },
      );
    if (answer === 'down') return new Response('', { status: 503 });
    return Response.json({ name: 'projects/airmax-test/messages/1' });
  };
  return calls;
}

function provider(tokens) {
  const removed = [];
  const prisma = {
    pushDevice: {
      findMany: async () => tokens.map(token => ({ token })),
      deleteMany: async ({ where }) => removed.push(...where.token.in),
    },
  };
  return { fcm: new FcmPushProvider(config(fcmEnv), prisma), removed };
}

test('pushes reach every device, signed as the service account', async () => {
  const calls = fakeGoogle({});
  const { fcm, removed } = provider([
    'phone-token-aaaaaaaa',
    'tab-token-bbbbbbbbbb',
  ]);
  await fcm.send('u1', 'Payment received', 'Thanks', eventId, {
    kind: 'billing',
    invoiceId: 'i1',
  });

  const [header, claims, signature] = calls.token[0].split('.');
  const verified = createVerify('RSA-SHA256')
    .update(`${header}.${claims}`)
    .verify(publicKey, Buffer.from(signature, 'base64url'));
  assert.equal(verified, true);
  const payload = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.equal(payload.iss, fcmEnv.FCM_CLIENT_EMAIL);
  assert.equal(
    payload.scope,
    'https://www.googleapis.com/auth/firebase.messaging',
  );
  assert.equal(payload.exp - payload.iat, 3600);

  assert.equal(calls.send.length, 2);
  const sent = calls.send[0];
  assert.equal(
    sent.url,
    'https://fcm.googleapis.com/v1/projects/airmax-test/messages:send',
  );
  assert.equal(sent.init.headers.Authorization, 'Bearer ya29.test');
  assert.deepEqual(sent.body.message.notification, {
    title: 'Payment received',
    body: 'Thanks',
  });
  assert.deepEqual(sent.body.message.data, {
    kind: 'billing',
    invoiceId: 'i1',
    notificationId: eventId,
  });
  assert.deepEqual(removed, []);
});

test('the access token is reused until it nears expiry', async () => {
  const calls = fakeGoogle({});
  const { fcm } = provider(['phone-token-aaaaaaaa']);
  await fcm.send('u1', 't', 'm', eventId);
  await fcm.send('u1', 't', 'm', eventId);
  assert.equal(calls.token.length, 1);
  assert.equal(calls.send.length, 2);
});

test('tokens FCM reports as gone are forgotten; one live device is enough', async () => {
  fakeGoogle({
    'old-token-cccccccccc': 'gone',
    'flaky-token-dddddddd': 'down',
  });
  const { fcm, removed } = provider([
    'old-token-cccccccccc',
    'flaky-token-dddddddd',
    'phone-token-aaaaaaaa',
  ]);
  await fcm.send('u1', 't', 'm', eventId);
  assert.deepEqual(removed, ['old-token-cccccccccc']);
});

test('a user with no devices costs no request; total failure is reported', async () => {
  const calls = fakeGoogle({ 'flaky-token-dddddddd': 'down' });
  await provider([]).fcm.send('u1', 't', 'm', eventId);
  assert.equal(calls.token.length + calls.send.length, 0);

  await assert.rejects(
    provider(['flaky-token-dddddddd']).fcm.send('u1', 't', 'm', eventId),
    { status: 503 },
  );
});

test('FCM settings are validated at startup', () => {
  assert.throws(
    () => config({ ...fcmEnv, FCM_PRIVATE_KEY: 'not-a-key' }),
    /FCM_PRIVATE_KEY must be the service account key/,
  );
  assert.throws(
    () => config({ PUSH_PROVIDER: 'fcm', FCM_PROJECT_ID: 'p' }),
    /FCM_CLIENT_EMAIL must be configured/,
  );
  assert.throws(
    () =>
      config({
        ...fcmEnv,
        NODE_ENV: 'production',
        FCM_API_BASE_URL: 'http://localhost:12113',
      }),
    /not allowed in production/,
  );
  assert.throws(
    () => config({ ...fcmEnv, FCM_API_BASE_URL: 'https://example.com' }),
    /localhost/,
  );
  const local = config({
    ...fcmEnv,
    FCM_API_BASE_URL: 'http://localhost:12113/',
  });
  assert.equal(local.fcmApiBase(), 'http://localhost:12113');
  assert.equal(local.fcmTokenUrl(), 'http://localhost:12113/token');
});

function deviceStore() {
  const ops = [];
  const tx = {
    pushDevice: {
      upsert: async args => ops.push(['upsert', args]),
      findMany: async args => {
        ops.push(['findMany', args]);
        return [{ id: 'stale-1' }];
      },
      deleteMany: async args => ops.push(['deleteMany', args]),
    },
  };
  const prisma = { ...tx, $transaction: async work => work(tx) };
  return { service: new PushDevicesService(prisma), ops };
}

test('registering moves a token to the current user and trims old installs', async () => {
  const { service, ops } = deviceStore();
  await service.register('u2', {
    token: 'phone-token-aaaaaaaa',
    platform: 'ios',
  });
  const [, upsert] = ops[0];
  assert.deepEqual(upsert.where, { token: 'phone-token-aaaaaaaa' });
  assert.deepEqual(upsert.update, { userId: 'u2', platform: 'IOS' });
  assert.equal(ops[1][1].skip, MAX_DEVICES_PER_USER);
  assert.deepEqual(ops[2][1].where, { id: { in: ['stale-1'] } });
});

test('unregistering only touches the caller’s own device', async () => {
  const { service, ops } = deviceStore();
  await service.unregister('u2', 'phone-token-aaaaaaaa');
  assert.deepEqual(ops[0][1].where, {
    userId: 'u2',
    token: 'phone-token-aaaaaaaa',
  });
});

test('notifications push string data only, and a push failure never fails the notice', async () => {
  const pushed = [];
  const service = new NotificationsService(
    {
      notification: {
        create: async ({ data }) => ({ id: eventId, ...data }),
      },
    },
    { sendToUser: () => {} },
    config(fcmEnv),
    {
      send: async (...args) => {
        pushed.push(args);
        throw new Error('push down');
      },
    },
  );
  const stored = await service.notifyUser('u1', {
    kind: 'billing',
    title: 'Payment received',
    message: 'Thanks',
    data: { invoiceId: 'i1', amount: 2500, nested: { a: 'b' } },
  });
  assert.equal(stored.id, eventId);
  assert.deepEqual(pushed[0][4], { kind: 'billing', invoiceId: 'i1' });
});
