# AIRMAX API

NestJS REST API for the AIRMAX mobile client and Next.js operations dashboard.

## Route map

See [`API_CONTRACT.md`](API_CONTRACT.md) for exact methods, paths, roles,
request/response DTOs, errors, pagination, and client integration limitations.
All routes use `/api/v1`.

Phase 4.3 adds admin customer/package/subscription/payment/complaint/audit APIs,
customer complaint and technician queue aliases, generic work-order status,
and the five-metric reports foundation. Technician operations retain ADMIN
access because the current schema has no technician login role.

All JSON endpoints use the shared `{ data, meta, errors }` envelope. The API
accepts a safe `X-Request-Id` value (letters, digits, `.`, `_`, `:`, or `-`, up
to 128 characters), generates one otherwise, and echoes it in both the response
header and envelope metadata. `204` responses and file/CSV responses are not
wrapped.

New admin and work-order lists use the shared opaque cursor helpers in
`src/common/pagination/cursor-pagination.ts` (default 25, maximum 100). Existing
business lists retain their array contracts.

For local development, start PostgreSQL and Redis with `docker compose up -d`,
copy `.env.example` to `.env`, then run `npm ci`, `npm run prisma:generate`,
`npm run prisma:migrate`, and `npm run dev` in this directory.

From the repository root, the complete development verification sequence is:

```sh
docker compose up -d postgres redis
cp server/.env.example server/.env
npm --prefix server run prisma:validate
npm --prefix server run prisma:generate
npm --prefix server run prisma:migrate
npm --prefix server run dev
```

After the API reports that it has started, verify the application, PostgreSQL,
and Redis from a second terminal:

```sh
npm --prefix server run runtime:smoke
```

The repository contains a development Compose definition but intentionally has
no production Dockerfile. Docker Desktop, Docker Engine with Compose, or
compatible externally managed PostgreSQL 17 and Redis 8 services are therefore
local prerequisites; this phase does not define a production container image.

Production must inject configuration through the deployment environment with an
explicit `NODE_ENV=production`. Required values include PostgreSQL with TLS,
Redis with `rediss://`, HTTPS `ADMIN_ORIGIN`, distinct JWT access/refresh
secrets, issuer, audience, and OTP pepper. Local hosts, example credentials,
debug logging, incomplete MikroTik configuration, and repository-local `.env`
loading are rejected in production. The authoritative variable checklist and
safe placeholders are documented in `.env.example`.

After producing the API build, use only the fail-closed database deployment
wrapper:

```bash
npm run db:deploy:preflight
npm run db:deploy:safe
npm run db:deploy:verify
npm run start:prod
```

`prisma:migrate` remains the local development command and must not be used as a
production deployment step. Direct `prisma migrate deploy` is deliberately not
exposed as a package script. See
[`../docs/database-deployment-runbook.md`](../docs/database-deployment-runbook.md)
for approvals, backup requirements, failure recovery, and sanitized reports.
The provider-neutral backup policy, evidence manifest contract, and isolated
restore rehearsal process are documented in
[`../docs/database-backup-policy.md`](../docs/database-backup-policy.md).

Payment callbacks must be verified by the provider before calling the idempotent verification service. MikroTik credentials remain server-side; the adapter returns a queued response until configured.
