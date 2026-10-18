require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { UnauthorizedException } = require('@nestjs/common');
const { ConfigService } = require('@nestjs/config');
const { JwtService } = require('@nestjs/jwt');
const {
  UserStatusService,
} = require('../dist/common/security/user-status.service.js');
const { AuthService } = require('../dist/auth/auth.service.js');

function fakeRedis({ failing = false } = {}) {
  const store = new Map();
  const fail = async () => {
    throw new Error('ECONNREFUSED');
  };
  return {
    store,
    get: failing ? fail : async key => store.get(key) ?? null,
    set: failing ? fail : async (key, value) => store.set(key, value),
    del: failing ? fail : async key => store.delete(key),
  };
}

function fakePrisma(user) {
  const calls = { lookups: 0 };
  return {
    calls,
    user: {
      findUnique: async () => {
        calls.lookups += 1;
        return user;
      },
    },
  };
}

test('account state is read from the database once, then served from cache', async () => {
  const prisma = fakePrisma({ role: 'CUSTOMER', status: 'ACTIVE' });
  const redis = fakeRedis();
  const service = new UserStatusService(prisma, redis);
  assert.deepEqual(await service.get('user-1'), {
    role: 'CUSTOMER',
    status: 'ACTIVE',
  });
  assert.deepEqual(await service.get('user-1'), {
    role: 'CUSTOMER',
    status: 'ACTIVE',
  });
  assert.equal(prisma.calls.lookups, 1);
  await service.invalidate('user-1');
  await service.get('user-1');
  assert.equal(prisma.calls.lookups, 2);
});

test('a Redis outage falls back to the database instead of failing requests', async () => {
  const prisma = fakePrisma({ role: 'ADMIN', status: 'SUSPENDED' });
  const service = new UserStatusService(prisma, fakeRedis({ failing: true }));
  assert.deepEqual(await service.get('user-1'), {
    role: 'ADMIN',
    status: 'SUSPENDED',
  });
  await service.invalidate('user-1');
  assert.equal(
    await new UserStatusService(fakePrisma(null), fakeRedis()).get('x'),
    null,
  );
});

test('login with an unknown identifier still performs a password hash comparison', async () => {
  const config = new ConfigService({
    JWT_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    JWT_ISSUER: 'airmax',
    JWT_AUDIENCE: 'airmax-clients',
    OTP_PEPPER: 'c'.repeat(32),
  });
  const service = new AuthService(
    { user: { findFirst: async () => null } },
    new JwtService(),
    config,
    {},
    { send: async () => undefined },
  );
  const started = process.hrtime.bigint();
  await assert.rejects(
    service.login('nobody@airmax.pk', 'wrong-password'),
    error =>
      error instanceof UnauthorizedException &&
      error.message === 'Invalid credentials',
  );
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  // A cost-12 bcrypt comparison takes well over this on any hardware.
  assert.ok(elapsedMs > 40, `expected bcrypt work, took ${elapsedMs}ms`);
});
