# AIRMAX admin

Phase 4.4 connects the existing Next.js table/card screens to the frozen
Phase 4.3 API. The backend contract authority remains
[server/API_CONTRACT.md](../server/API_CONTRACT.md).

## Run and verify

Copy `.env.example` to `.env.local`, set `AIRMAX_API_URL` to the NestJS `/api/v1`
URL, and run `npm run dev` from `admin/`. Login requires an ACTIVE ADMIN account
in the backend. No default credentials are supplied.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Production requires an explicit HTTPS backend URL, as enforced by the existing
configuration. Build verification can use
`AIRMAX_API_URL=https://api.airmax.example/api/v1 npm run build`; this placeholder
is not a functioning runtime API. No backend fetch is made during prerendering.

## Data flow and authentication

Previously, every resource page contained literal rows and the overview used
literal metrics. The unused server fetch helper returned raw JSON. Login read
`session.accessToken` instead of `session.data.accessToken` and had no refresh,
role validation, or logout. Next.js has no React Query or Axios installation.

Now the browser calls same-origin `/api/session` and `/api/backend/...` routes.
Only the Next.js server contacts NestJS. The shared backend client adds Bearer
authentication and a request ID, uses a 15-second timeout and no-store requests,
validates the envelope, and normalizes failures. Browser consumers use `data`
and preserve cursor metadata. The React hook supplies loading, error, empty,
retry and reload states without adding a state library. Mutations reload their
resource; navigation remounts fetch fresh data. Late responses from an old
request are ignored.

Login accepts only active administrators. Access and refresh tokens stay on
the server. The browser receives a random opaque session identifier in an
HttpOnly, SameSite=Lax cookie, also Secure in production. Sessions expire after
eight hours. Protected layouts reject unknown sessions. The API enforces the
live role and status on every request, and the dashboard re-confirms the
administrator role through `/users/me` at most once a minute, ending the session
if it changed. A 401 triggers one coordinated refresh and retry. Failed refresh
authentication invalidates the session. A per-session lock (in Redis when
configured) ensures only one rotation runs, so replicas never replay the old
refresh token. Logout clears the session and asks NestJS to revoke its refresh
token. If revocation fails, the UI reports that remote revocation is
unconfirmed.

Mutation handlers require same-origin requests, and the API proxy uses an
explicit path/method allowlist. Only a well-formed `Idempotency-Key` header is
forwarded, for recording payments. Tokens are never returned in browser JSON or
stored in localStorage. Authenticated responses are not cached.

**Session storage:** set `ADMIN_SESSION_REDIS_URL` (`rediss://` in production)
and `ADMIN_SESSION_SECRET` (at least 32 characters). Sessions are then stored in
Redis, encrypted with AES-256-GCM under keys derived from a hash of the session
id. They survive restarts and are shared by every replica. Production refuses
to start without them. Without Redis (development and tests), sessions are
process-local, bounded to 10,000, and a restart logs users out.

## Admin workflows

- **Accounts** (`/users`): activate pending registrations, suspend or reactivate
  accounts, and create a customer profile for a customer account.
- **Customer detail**: change customer status, generate an invoice, issue a
  generated invoice, cancel it, and record an offline payment.
- **Complaint detail**: update status and assign a technician.
- **Payments**: confirm or fail pending offline payments. Stripe payments
  settle through the webhook.
- **Settings**: run billing automation once.

## Connected screens

| Screen            | Backend contracts                                                                   |
| ----------------- | ----------------------------------------------------------------------------------- |
| Overview, reports | GET /reports/foundation                                                             |
| Customers         | GET /admin/customers; cursor pagination; search within current page                 |
| Customer detail   | GET /admin/customers/:id, /customers/:id/subscriptions, /customers/:id/invoices     |
| Packages          | GET and POST /admin/packages; PATCH /admin/packages/:id                             |
| Payments          | GET /admin/payments                                                                 |
| Subscriptions     | GET /admin/subscriptions                                                            |
| Complaints        | GET /admin/complaints and /admin/complaints/:id; PATCH /admin/complaints/:id/status |
| Audit             | GET /admin/audit                                                                    |

Five overview metrics follow the backend definitions: total customers, total
subscriptions, paid-invoice revenue (decimal string), open complaints, and total
technicians. Currency strings are displayed without floating-point rounding.

Complaint status options use the complaint enum PENDING/ASSIGNED/IN_PROGRESS/
RESOLVED/CLOSED. These are distinct from work-order states ASSIGNED/ACCEPTED/
IN_PROGRESS/COMPLETED. The detail screen displays existing work-order states;
it does not mutate that workflow. Backend services exclusively enforce valid
complaint transitions and return conflicts to the form.

## Removed mock assumptions and remaining mismatches

Removed all sample customers, packages, payments, complaints, report exports,
overview totals/trends, and invented uptime/collection/SLA values from the
connected screens. Unavailable metrics are described as unavailable. Removed
inert add-customer, generate-bills, export-queue, and generate-report buttons
from these screens. Package forms, detail links, pagination and audit navigation
use the existing visual styles. Global CSS and existing card styling remain
unchanged. Settings remains the existing informational shell.

The frozen APIs do not offer server-side customer search, package subscriber
counts, advanced report filters/exports or audit entity/recent/write routes.
Search is explicitly scoped to the current page; users can paginate. The admin
reports/audit screens consume only the contracts that exist. Legacy React
Native reports/audit services under `src/` are outside this Next.js integration
scope and were not changed. No backend, schema or lifecycle files changed.

## Verification scope

Node tests exercise actual route handlers and session/client functions with
mocked Next.js cookies and backend fetch responses. They cover login, role
checks, refresh concurrency, logout, CSRF, API allowlisting, loading the required
resources, mutations/conflicts and envelope handling. Server-rendered component
tests cover metrics, rows, loading/error/empty states and removal of mock values.
These are fixture-backed integration tests, not a live PostgreSQL/Redis or
browser end-to-end run. Live acceptance requires the configured NestJS service
and an administrator account.

Phase 4.5 must wait for approval.

## Phase 4.4 review results

TypeScript, ESLint, and the Next.js production build passed. All 20 tests
passed. The production build used the non-live placeholder URL described above;
it confirms compilation, not live backend connectivity. The initial sandbox
worker-port restriction was resolved by an approved build rerun.

Changed and added files (relative to the repository):

- `admin/README.md`
- `admin/app/(dashboard)/audit/page.tsx`
- `admin/app/(dashboard)/complaints/[id]/page.tsx`
- `admin/app/(dashboard)/complaints/page.tsx`
- `admin/app/(dashboard)/customers/[id]/page.tsx`
- `admin/app/(dashboard)/customers/page.tsx`
- `admin/app/(dashboard)/layout.tsx`
- `admin/app/(dashboard)/packages/page.tsx`
- `admin/app/(dashboard)/page.tsx`
- `admin/app/(dashboard)/payments/page.tsx`
- `admin/app/(dashboard)/reports/page.tsx`
- `admin/app/(dashboard)/subscriptions/page.tsx`
- `admin/app/api/backend/[...path]/route.ts`
- `admin/app/api/session/route.ts`
- `admin/app/login/page.tsx`
- `admin/components/data-controls.tsx`
- `admin/components/foundation.tsx`
- `admin/components/logout.tsx`
- `admin/components/resource-page.tsx`
- `admin/components/sidebar.tsx`
- `admin/lib/api.ts`
- `admin/lib/backend.ts`
- `admin/lib/models.ts`
- `admin/lib/route-security.ts`
- `admin/lib/session.ts`
- `admin/lib/use-api.ts`
- `admin/package.json`
- `admin/proxy.ts`
- `admin/test/integration.test.cjs`
- `admin/test/register.cjs`
- `admin/test/screens.test.cjs`
