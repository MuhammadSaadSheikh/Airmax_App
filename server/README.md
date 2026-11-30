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

Payment callbacks must be verified by the provider before calling the idempotent verification service. MikroTik credentials remain server-side; the isolated network adapter fails closed until configured.

## Phase 5.1 MikroTik foundation

`MikroTikModule` exports only `NetworkService`, the admin-authorized boundary for backend callers. Its internal service delegates to a replaceable `MikroTikProvider` and RouterOS HTTPS REST adapter. The only workflow that calls the router is billing automation (below), which can only enable or disable a PPPoE user.

Configure `MIKROTIK_HOST`, `MIKROTIK_PORT` (443), `MIKROTIK_USERNAME`, `MIKROTIK_PASSWORD`, and `MIKROTIK_API_MODE=rest-https` through the runtime environment. Optional timeout/read-retry settings and the legacy `MIKROTIK_BASE_URL` alias are documented in `.env.example`. Startup validates configuration without contacting the router. Use trusted TLS and a dedicated restricted RouterOS account; private management networks are supported.

See [Phase 5.1 architecture, environment and review](../docs/phase-5.1-mikrotik-integration.md) for operation semantics, security controls, test evidence, limitations and future provisioning readiness.

## Operations

**First administrator.** Registration creates `PENDING` accounts that cannot
sign in. Create the first administrator once:

```sh
ADMIN_BOOTSTRAP_NAME="Ops Admin" ADMIN_BOOTSTRAP_PHONE=+923000000000 \
ADMIN_BOOTSTRAP_PASSWORD='<12+ characters>' npm run admin:bootstrap
```

The script refuses to run once any `ADMIN` exists. After that, administrators
activate accounts with `PATCH /users/:id/status` (the dashboard's Accounts
page).

**Account state.** Every authenticated request checks the user's current
status and role, cached in Redis for 30 seconds and cleared on status change.
Suspended or disabled users lose access immediately.

**Rate limits.** Every route is limited (120 requests/minute per user, or per
IP when anonymous). Authentication routes have stricter per-account limits.
Counters live in Redis and are shared by replicas. Set `TRUST_PROXY_HOPS` to
the number of proxies in front of the API so limits key on the real client
IP.

**Audit trail.** Privileged mutations write an `AuditLog` row (actor, action,
entity, request ID, redacted request fields) after they succeed. Read it with
`GET /admin/audit` (filters: `entityType`, `entityId`, `actorId`, `action`),
`/admin/audit/recent` and `/admin/audit/entity/:type/:id`.

**Notifications.** Customers receive an in-app notification, plus a socket
event on `/events` and a push when `PUSH_PROVIDER` is configured. This happens
for issued, overdue and cancelled invoices, complaint updates, Stripe payment
results, and service suspension or restoration. Sockets must authenticate with
`auth: { token: <access token> }`.

**Billing automation.** `BILLING_AUTOMATION_ENABLED=true` runs a pass every
`BILLING_AUTOMATION_INTERVAL_MINUTES`; `POST /admin/billing/run` runs one now.
A pass marks overdue invoices, issues renewal invoices
`BILLING_INVOICE_LEAD_DAYS` before the period ends (due after
`BILLING_PAYMENT_TERMS_DAYS`), and, only when `BILLING_SUSPENSION_ENABLED=true`,
suspends subscriptions overdue beyond `BILLING_SUSPENSION_GRACE_DAYS` and
disables their PPPoE user. It restores only subscriptions it suspended, once
nothing overdue remains. Renewal invoice numbers are deterministic per period,
so a repeated pass cannot double-bill. A Redis lock keeps passes to one
replica.

**Refunds.** A full refund reopens the invoice as `PENDING` (or `OVERDUE`)
unless another payment covers it. Stripe payments must be refunded through
`POST /integrations/payments/:id/refund`; the manual refund route refuses them.
