require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ConfigService } = require('@nestjs/config');
const { JwtService } = require('@nestjs/jwt');
const {
  RedisThrottlerStorage,
  authTracker,
  createDefaultTracker,
  createThrottlerOptions,
  hasAuthLimit,
} = require('../dist/common/security/throttling.js');
const { AuthController } = require('../dist/auth/auth.controller.js');
const {
  CustomerCheckoutController,
} = require('../dist/integrations/external/external.controller.js');

const securityValues = {
  JWT_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  JWT_ISSUER: 'airmax',
  JWT_AUDIENCE: 'airmax-clients',
  OTP_PEPPER: 'c'.repeat(32),
};
const config = new ConfigService(securityValues);
const jwt = new JwtService();

const context = (Class, handler) => ({
  getClass: () => Class,
  getHandler: () => Class.prototype[handler],
});

test('Redis storage reports hits, expiry and blocking from one atomic script', async () => {
  const calls = [];
  const storage = new RedisThrottlerStorage({
    eval: async (...args) => {
      calls.push(args);
      return [6, 42_100, 1, 60_000];
    },
  });
  const record = await storage.increment('k', 60_000, 5, 0, 'auth');
  assert.deepEqual(record, {
    totalHits: 6,
    timeToExpire: 43,
    isBlocked: true,
    timeToBlockExpire: 60,
  });
  const [, keyCount, hitKey, blockKey, ttl, limit, block] = calls[0];
  assert.equal(keyCount, 2);
  assert.equal(hitKey, 'throttle:auth:k');
  assert.equal(blockKey, 'throttle:auth:k:blocked');
  assert.deepEqual([ttl, limit, block], ['60000', '5', '60000']);
});

test('a Redis outage blocks auth routes but lets general traffic through', async () => {
  const storage = new RedisThrottlerStorage({
    eval: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  const auth = await storage.increment('k', 60_000, 5, 60_000, 'auth');
  assert.equal(auth.isBlocked, true);
  const general = await storage.increment('k', 60_000, 120, 60_000, 'default');
  assert.equal(general.isBlocked, false);
  assert.equal(general.totalHits, 0);
});

test('auth limits key on IP plus account, never on the raw identifier', () => {
  const a = authTracker({
    ip: '10.0.0.1',
    body: { identifier: 'Ops@Airmax.pk' },
  });
  const b = authTracker({
    ip: '10.0.0.1',
    body: { identifier: 'ops@airmax.pk ' },
  });
  const other = authTracker({
    ip: '10.0.0.1',
    body: { identifier: 'x@airmax.pk' },
  });
  assert.equal(a, b);
  assert.notEqual(a, other);
  assert.ok(a.startsWith('10.0.0.1:'));
  assert.ok(!a.includes('airmax'));
  assert.equal(authTracker({ ip: '10.0.0.1', body: {} }), '10.0.0.1');
});

test('general limits key on the verified user, else on the client IP', async () => {
  const tracker = createDefaultTracker(jwt, config);
  const token = await jwt.signAsync(
    { sub: 'user-1', tokenType: 'access' },
    {
      secret: securityValues.JWT_SECRET,
      issuer: 'airmax',
      audience: 'airmax-clients',
      algorithm: 'HS256',
    },
  );
  assert.equal(
    await tracker({
      ip: '1.2.3.4',
      headers: { authorization: `Bearer ${token}` },
    }),
    'user:user-1',
  );
  const forged = await jwt.signAsync(
    { sub: 'victim', tokenType: 'access' },
    { secret: 'z'.repeat(32), algorithm: 'HS256' },
  );
  assert.equal(
    await tracker({
      ip: '1.2.3.4',
      headers: { authorization: `Bearer ${forged}` },
    }),
    'ip:1.2.3.4',
  );
  assert.equal(await tracker({ ip: '1.2.3.4', headers: {} }), 'ip:1.2.3.4');
});

test('the auth bucket applies only to routes that declare an auth limit', () => {
  assert.equal(hasAuthLimit(context(AuthController, 'login')), true);
  assert.equal(
    hasAuthLimit(context(CustomerCheckoutController, 'start')),
    false,
  );
  const options = createThrottlerOptions({ eval: async () => [] }, jwt, config);
  const [general, auth] = options.throttlers;
  assert.equal(general.name, 'default');
  assert.equal(general.limit, 120);
  assert.equal(auth.skipIf(context(CustomerCheckoutController, 'start')), true);
  assert.equal(auth.skipIf(context(AuthController, 'login')), false);
});
