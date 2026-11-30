require('reflect-metadata');

const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const {
  ExternalConfig,
} = require('../dist/integrations/external/external.config.js');
const {
  AndroidGatewaySmsProvider,
} = require('../dist/integrations/external/android-sms-gateway.provider.js');
const {
  ExternalOtpDeliveryProvider,
} = require('../dist/integrations/external/communication.service.js');

const phone = '+923001234567';
const gatewayEnv = {
  OTP_PROVIDER: 'android-gateway',
  SMS_GATEWAY_USERNAME: 'office',
  SMS_GATEWAY_PASSWORD: 'secret',
  SMS_GATEWAY_CONFIRM_SECONDS: '5',
};
const config = values => new ExternalConfig({ get: key => values[key] });

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

/** Answers the POST with `created`, then each poll with the next state. */
function fakeGateway(created, states = []) {
  const calls = [];
  global.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (created === 'reject') return new Response('', { status: 401 });
    const body =
      init.method === 'POST' ? created : { id: 'm1', state: states.shift() };
    return new Response(JSON.stringify(body), { status: 202 });
  };
  return calls;
}

function gateway(env = gatewayEnv) {
  const provider = new AndroidGatewaySmsProvider(config(env));
  provider.pause = async () => {};
  return provider;
}

test('the gateway receives a short-lived, expedited OTP from the chosen SIM', async () => {
  const calls = fakeGateway({ id: 'm1', state: 'Pending' }, ['Sent']);
  const outcome = await gateway({
    ...gatewayEnv,
    SMS_GATEWAY_SIM_NUMBER: '2',
  }).sendOtp(phone, 'code 123456');
  assert.equal(outcome, 'sent');
  assert.equal(calls[0].url, 'https://api.sms-gate.app/3rdparty/v1/messages');
  assert.equal(
    calls[0].init.headers.Authorization,
    `Basic ${Buffer.from('office:secret').toString('base64')}`,
  );
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    textMessage: { text: 'code 123456' },
    phoneNumbers: [phone],
    ttl: 300,
    priority: 100,
    withDeliveryReport: true,
    simNumber: 2,
  });
  assert.equal(calls[1].url.endsWith('/messages/m1'), true);
});

test('the gateway reports failed, rejected and unconfirmed messages', async () => {
  fakeGateway({ id: 'm1', state: 'Pending' }, ['Processing', 'Failed']);
  assert.equal(await gateway().sendOtp(phone, 'x'), 'failed');

  fakeGateway('reject');
  assert.equal(await gateway().sendOtp(phone, 'x'), 'failed');

  // The phone is offline: the message stays queued past the wait.
  const calls = fakeGateway({ id: 'm1', state: 'Pending' });
  assert.equal(
    await gateway({ ...gatewayEnv, SMS_GATEWAY_CONFIRM_SECONDS: '0' }).sendOtp(
      phone,
      'x',
    ),
    'unconfirmed',
  );
  assert.equal(calls.length, 1);
});

function delivery({ outcome, email = null, env = {} }) {
  const sent = { sms: [], email: [], lookups: 0 };
  const provider = new ExternalOtpDeliveryProvider(
    {
      deliver: async (...args) => {
        if (outcome === 'twilio-down') throw new Error('twilio down');
        sent.sms.push(args);
      },
    },
    { send: async (...args) => sent.email.push(args) },
    config({
      ...gatewayEnv,
      EMAIL_PROVIDER: 'resend',
      EMAIL_API_KEY: 'k',
      EMAIL_FROM: 'otp@airmax.pk',
      ...env,
    }),
    { sendOtp: async () => outcome },
    {
      user: {
        findUnique: async () => {
          sent.lookups += 1;
          return email === undefined ? null : { email };
        },
      },
    },
  );
  return { provider, sent };
}

test('a sent SMS never touches email', async () => {
  const { provider, sent } = delivery({ outcome: 'sent', email: 'a@x.pk' });
  assert.equal(await provider.send(phone, '123456'), 'sms');
  assert.deepEqual([sent.email, sent.lookups], [[], 0]);
});

test('an SMS that fails or stalls falls back to the account email', async () => {
  for (const outcome of ['failed', 'unconfirmed']) {
    const { provider, sent } = delivery({ outcome, email: 'a@x.pk' });
    assert.equal(await provider.send(phone, '123456'), 'email');
    assert.equal(sent.email[0][0], 'a@x.pk');
    assert.match(sent.email[0][2], /123456/);
  }
});

test('without an email a queued SMS still counts, a failed one is an error', async () => {
  assert.equal(
    await delivery({ outcome: 'unconfirmed' }).provider.send(phone, '1'),
    'sms',
  );
  await assert.rejects(
    delivery({ outcome: 'failed' }).provider.send(phone, '1'),
    {
      status: 503,
    },
  );
  // Email delivery not configured: no account lookup at all.
  const { provider, sent } = delivery({
    outcome: 'failed',
    email: 'a@x.pk',
    env: { EMAIL_PROVIDER: 'disabled' },
  });
  await assert.rejects(provider.send(phone, '1'), { status: 503 });
  assert.equal(sent.lookups, 0);
});

test('a Twilio outage falls back to email the same way', async () => {
  const { provider, sent } = delivery({
    outcome: 'twilio-down',
    email: 'a@x.pk',
    env: {
      OTP_PROVIDER: 'twilio',
      OTP_API_KEY: 'k',
      TWILIO_ACCOUNT_SID: 'AC1',
      TWILIO_API_KEY_SID: 'SK1',
      SMS_FROM: '+15550000000',
    },
  });
  assert.equal(await provider.send(phone, '123456'), 'email');
  assert.equal(sent.email.length, 1);
});

test('gateway settings are validated at startup', () => {
  assert.throws(
    () => config({ OTP_PROVIDER: 'android-gateway' }),
    /SMS_GATEWAY_USERNAME must be configured/,
  );
  assert.throws(
    () =>
      config({
        ...gatewayEnv,
        NODE_ENV: 'production',
        SMS_GATEWAY_URL: 'http://192.168.1.20:8080',
      }),
    /https in production/,
  );
  assert.throws(
    () => config({ ...gatewayEnv, SMS_GATEWAY_SIM_NUMBER: '4' }),
    /1, 2 or 3/,
  );
  assert.throws(
    () => config({ ...gatewayEnv, SMS_GATEWAY_CONFIRM_SECONDS: '60' }),
    /0 to 20/,
  );
  // A phone's local server is fine during development.
  assert.equal(
    config({
      ...gatewayEnv,
      SMS_GATEWAY_URL: 'http://192.168.1.20:8080/',
    }).smsGatewayUrl(),
    'http://192.168.1.20:8080',
  );
});
