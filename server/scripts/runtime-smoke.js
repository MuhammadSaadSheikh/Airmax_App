const assert = require('node:assert/strict');

const baseUrl = (process.env.AIRMAX_API_URL ?? 'http://127.0.0.1:4000/api/v1')
  .trim()
  .replace(/\/+$/, '');

async function requestHealth(path) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5_000),
  });
  const body = await response.json();
  assert.equal(
    response.status,
    200,
    `${path} returned HTTP ${response.status}`,
  );
  assert.equal(body.errors.length, 0, `${path} returned API errors`);
  return body.data;
}

async function main() {
  const liveness = await requestHealth('/health/live');
  assert.equal(liveness.status, 'alive');

  const readiness = await requestHealth('/health/ready');
  assert.equal(readiness.status, 'ready');
  assert.deepEqual(readiness.dependencies, { database: 'up', redis: 'up' });

  process.stdout.write(
    `AIRMAX backend is live and ready at ${baseUrl}; PostgreSQL and Redis are up.\n`,
  );
}

main().catch(error => {
  process.stderr.write(`AIRMAX runtime smoke failed: ${error.message}\n`);
  process.exitCode = 1;
});
