const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ConfigService, ConfigModule } = require('@nestjs/config');
const {
  MikroTikConfig,
  validateMikroTikConfig,
} = require('../dist/integrations/mikrotik/mikrotik.config');
const {
  MikroTikRestProvider,
} = require('../dist/integrations/mikrotik/mikrotik.provider');
const {
  MikroTikService,
} = require('../dist/integrations/mikrotik/mikrotik.service');
const {
  NetworkService,
} = require('../dist/integrations/mikrotik/network.service');
const config = {
  MIKROTIK_HOST: '10.0.0.2',
  MIKROTIK_USERNAME: 'airmax-api',
  MIKROTIK_PASSWORD: 'test-secret',
  MIKROTIK_TIMEOUT_MS: 100,
  MIKROTIK_READ_RETRIES: 1,
};
const provider = overrides =>
  new MikroTikRestProvider(
    new MikroTikConfig(new ConfigService({ ...config, ...overrides })),
  );
const response = value => new Response(JSON.stringify(value), { status: 200 });
async function withFetch(fake, run) {
  const old = global.fetch;
  global.fetch = fake;
  try {
    await run();
  } finally {
    global.fetch = old;
  }
}
const code = expected => error =>
  error.code === expected && !JSON.stringify(error).includes('test-secret');
const status = [
  {
    uptime: '1d2h3m',
    'cpu-load': '12',
    password: 'test-secret',
    address: '10.0.0.2',
  },
];
test('MikroTik configuration is optional, validates credentials and accepts private HTTPS management networks', () => {
  assert.equal(validateMikroTikConfig({}).baseUrl, undefined);
  assert.equal(
    validateMikroTikConfig({ ...config, NODE_ENV: 'production' }).baseUrl,
    'https://10.0.0.2',
  );
  for (const override of [
    { MIKROTIK_PASSWORD: '' },
    { MIKROTIK_API_MODE: 'api' },
    { MIKROTIK_PORT: 0 },
    { MIKROTIK_TIMEOUT_MS: 999999 },
    { MIKROTIK_HOST: 'host/path' },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
    { MIKROTIK_BASE_URL: 'https://other.test' },
  ])
    assert.throws(() => validateMikroTikConfig({ ...config, ...override }));
  assert.throws(() =>
    validateMikroTikConfig({
      ...config,
      NODE_ENV: 'production',
      MIKROTIK_USERNAME: 'admin',
    }),
  );
  assert.throws(() =>
    validateMikroTikConfig({
      MIKROTIK_BASE_URL: 'http://router.test',
      MIKROTIK_USERNAME: 'user',
      MIKROTIK_PASSWORD: 'secret',
    }),
  );
});
test('disabled provider fails closed without pretending to queue', async () => {
  const instance = new MikroTikRestProvider(
    new MikroTikConfig(new ConfigService({})),
  );
  await assert.rejects(instance.connect(), code('NOT_CONFIGURED'));
});
test('connect checks health, status is sanitized, disconnect blocks operations', async () => {
  await withFetch(
    async (url, init) => {
      assert.match(url, /\/rest\/system\/resource/);
      assert.equal(init.redirect, 'error');
      assert.equal(
        init.headers.Authorization,
        `Basic ${Buffer.from('airmax-api:test-secret').toString('base64')}`,
      );
      return response(status);
    },
    async () => {
      const router = provider();
      await router.connect();
      assert.deepEqual(await router.getRouterStatus(), {
        reachable: true,
        uptime: '1d2h3m',
        cpuLoad: 12,
      });
      await router.disconnect();
      await assert.rejects(router.getRouterStatus(), code('DISCONNECTED'));
      await router.connect();
    },
  );
});
test('transient reads retry within bounds but authentication and invalid commands do not', async () => {
  let calls = 0;
  await withFetch(
    async () => {
      calls++;
      return calls === 1 ? new Response('', { status: 503 }) : response(status);
    },
    async () => {
      await provider().connect();
      assert.equal(calls, 2);
    },
  );
  for (const [http, expected] of [
    [401, 'AUTHENTICATION_FAILED'],
    [403, 'AUTHENTICATION_FAILED'],
    [400, 'INVALID_COMMAND'],
    [404, 'USER_NOT_FOUND'],
  ]) {
    calls = 0;
    await withFetch(
      async () => {
        calls++;
        return new Response('test-secret', { status: http });
      },
      async () => {
        await assert.rejects(provider().connect(), code(expected));
        assert.equal(calls, 1);
      },
    );
  }
});
test('timeouts and connection failures are mapped without raw details', async () => {
  await withFetch(
    async () => {
      throw new Error('test-secret at 10.0.0.2');
    },
    async () => {
      await assert.rejects(
        provider({ MIKROTIK_READ_RETRIES: 0 }).connect(),
        code('NETWORK_FAILURE'),
      );
    },
  );
  await withFetch(
    (_url, init) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 1000);
        init.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('aborted'));
        });
      }),
    async () => {
      await assert.rejects(
        provider({ MIKROTIK_READ_RETRIES: 0 }).connect(),
        code('TIMEOUT'),
      );
    },
  );
});
test('disconnect cancels an in-flight health check', async () => {
  let started;
  const ready = new Promise(resolve => {
    started = resolve;
  });
  await withFetch(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('abort')));
        started();
      }),
    async () => {
      const router = provider();
      const pending = router.connect();
      await ready;
      await router.disconnect();
      await assert.rejects(pending, code('DISCONNECTED'));
    },
  );
});
test('malformed and oversized router responses fail safely', async () => {
  for (const body of [
    'not-json',
    JSON.stringify({ password: 'test-secret' }),
    JSON.stringify([{ uptime: 'bad address', 'cpu-load': '12' }]),
    ' '.repeat(262145),
  ]) {
    await withFetch(
      async () => new Response(body),
      async () => {
        await assert.rejects(provider().connect(), code('INVALID_RESPONSE'));
      },
    );
  }
});
test('PPPoE management resolves internal IDs, disables new accounts and never retries writes', async () => {
  const calls = [];
  await withFetch(
    async (url, init) => {
      calls.push({ url, init });
      if (init.method === 'GET') return response([]);
      return response({ password: 'test-secret' });
    },
    async () => {
      assert.equal(
        await provider().createUser({
          username: 'alice',
          password: 'subscriber-secret',
          profile: '10M',
        }),
        undefined,
      );
      assert.equal(calls[1].init.method, 'PUT');
      assert.equal(JSON.parse(calls[1].init.body).disabled, 'true');
    },
  );
  let writes = 0;
  await withFetch(
    async (url, init) => {
      if (init.method === 'GET')
        return response([{ '.id': '*A', disabled: 'false' }]);
      writes++;
      assert.match(url, /ppp\/secret\/\*A$/);
      assert.equal(init.method, 'PATCH');
      throw new Error('uncertain write');
    },
    async () => {
      await assert.rejects(
        provider().disableUser('alice'),
        code('NETWORK_FAILURE'),
      );
      assert.equal(writes, 1);
    },
  );
});
test('user status omits router/private data; missing users and invalid names are safe', async () => {
  await withFetch(
    async url =>
      response(
        url.includes('/secret')
          ? [{ '.id': '*A', disabled: 'false' }]
          : [{ '.id': '*B', address: '10.0.0.3' }],
      ),
    async () => {
      assert.deepEqual(await provider().getUserStatus('alice'), {
        exists: true,
        enabled: true,
        activeSessions: 1,
      });
      await assert.rejects(
        provider().getUserStatus('../secret'),
        code('INVALID_COMMAND'),
      );
    },
  );
  await withFetch(
    async () => response([]),
    async () => {
      await assert.rejects(
        provider().enableUser('missing'),
        code('USER_NOT_FOUND'),
      );
    },
  );
});
test('bandwidth sampling is one-shot and returns only numeric rates', async () => {
  await withFetch(
    async (_url, init) => {
      if (init.method === 'GET')
        return response([{ '.id': '*B', type: 'pppoe-in' }]);
      assert.equal(JSON.parse(init.body).once, '');
      return response([
        {
          'rx-bits-per-second': '120',
          'tx-bits-per-second': '240',
          name: 'private',
        },
      ]);
    },
    async () => {
      const usage = await provider().getBandwidthUsage('alice');
      assert.equal(usage.rxBitsPerSecond, 120);
      assert.equal(usage.txBitsPerSecond, 240);
      assert.equal(usage.name, undefined);
    },
  );
});
test('NetworkService enforces admin access and facade supports every provider operation', async () => {
  let calls = 0;
  const methods = [
    'connect',
    'disconnect',
    'getRouterStatus',
    'getUserStatus',
    'createUser',
    'updateUser',
    'disableUser',
    'enableUser',
    'getBandwidthUsage',
  ];
  const fake = Object.fromEntries(
    methods.map(name => [
      name,
      async () => {
        calls++;
        return name;
      },
    ]),
  );
  const network = new NetworkService(new MikroTikService(fake));
  for (const name of methods) {
    await assert.rejects(
      network[name]({ role: 'CUSTOMER', tokenType: 'access' }),
      /administrator/,
    );
    assert.equal(
      await network[name]({
        role: 'ADMIN',
        tokenType: 'access',
        sub: 'admin-id',
      }),
      name,
    );
  }
  assert.equal(calls, methods.length);
});
test('MikroTik module loads offline, exports only its services and exposes no controllers', async () => {
  const { Module } = require('@nestjs/common');
  const { NestFactory } = require('@nestjs/core');
  const {
    MikroTikModule,
  } = require('../dist/integrations/mikrotik/mikrotik.module');
  const {
    SubscriptionNetworkSync,
  } = require('../dist/integrations/mikrotik/subscription-network-sync.service');
  assert.deepEqual(Reflect.getMetadata('exports', MikroTikModule), [
    NetworkService,
    SubscriptionNetworkSync,
  ]);
  assert.equal(Reflect.getMetadata('controllers', MikroTikModule), undefined);
  // The app provides Prisma and Redis globally; stand-ins keep this offline.
  const { Global } = require('@nestjs/common');
  const { PrismaService } = require('../dist/prisma/prisma.service');
  const { RedisService } = require('../dist/redis/redis.service');
  class Infrastructure {}
  Global()(Infrastructure);
  Module({
    providers: [
      { provide: PrismaService, useValue: {} },
      { provide: RedisService, useValue: {} },
    ],
    exports: [PrismaService, RedisService],
  })(Infrastructure);
  class Root {}
  Module({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      Infrastructure,
      MikroTikModule,
    ],
  })(Root);
  const app = await NestFactory.createApplicationContext(Root, {
    logger: false,
    abortOnError: false,
  });
  try {
    assert.ok(app.get(NetworkService));
  } finally {
    await app.close();
  }
});
