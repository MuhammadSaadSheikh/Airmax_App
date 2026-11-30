# Phase 4.5 — Mobile backend integration

## Scope and current flow

The React Native customer application consumes the frozen NestJS API through
its existing live service adapters, DTO mappers and React Query hooks. Zustand
holds local authentication state. This phase completes gaps in that existing
integration rather than replacing the architecture. No backend, database,
Next.js admin, technician lifecycle, complaint lifecycle or design-system files
were changed. The previously staged Phase 4.4 admin changes were preserved.

Before this phase, `npm run android` selected mockDebug even though live
adapters existed. Customer profile, package, subscription, invoice, payment,
complaint, technician visibility and notification services already selected
live implementations outside the explicit mock environment. Billing's shared
factory still supplied example saved cards/wallets to live mode, and transaction
history requested payments for every invoice simultaneously. Current-bill and
invoice-list queries also repeated the same invoice request. Customer complaint
lists used the older customer-ID alias.

Now default Android development commands use developmentLiveDebug. The flow is:
customer screen → React Query → environment-selected live service → DTO mapper/
shared API client → `/api/v1` NestJS routes. The API client adds Bearer tokens,
request IDs, timeouts and normalized errors, unwraps the global envelope and
coordinates one refresh/retry on 401. No live service falls back to mock data
when the API is unavailable.

## Connected screens and route reconciliation

All routes below are relative to `/api/v1`. IDs for customer-scoped calls come
from `/customers/me`, not connection labels. NestJS enforces resource ownership.
The requested convenience routes do not exist in Phase 4.3; their actual
contracts are consumed without adding backend aliases.

| Feature / requested route                   | Existing contract consumed                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| Login, session restore, logout              | POST /auth/login, /auth/refresh, /auth/logout                                  |
| Registration and OTP                        | POST /auth/register, /auth/otp, /auth/otp/verify                               |
| Profile /customers/profile                  | GET /customers/me; GET /users/me for authenticated identity                    |
| Personal information edits                  | PATCH /customers/:id                                                           |
| Package list and detail                     | GET /packages, /packages/:id                                                   |
| Current package /subscriptions/current      | GET /customers/:id/subscriptions; existing mapper selects current subscription |
| Current bill /billing/current               | GET /customers/:id/invoices; existing current-bill mapper                      |
| Invoice list /invoices                      | GET /customers/:id/invoices                                                    |
| Invoice detail/receipt                      | GET /invoices/:id                                                              |
| Billing history /billing/history            | GET /customers/:id/invoices plus GET /invoices/:id/payments                    |
| Payment status                              | GET /payments/:id; existing payment/receipt mapper                             |
| Complaint submission and history            | POST /complaints, GET /complaints/my, GET /complaints/:id                      |
| Assigned technician and work-order tracking | GET /complaints/:id/technician, /work-orders/:id                               |
| Notifications and read state                | GET /notifications, PATCH /notifications/:id/read                              |

Covered screens include customer home, profile/edit profile, package catalogue/
detail/current package, billing center, invoice list/detail, payment history and
status/receipt screens, complaint creation/list/detail/timeline, technician/work
order visibility, and notification list/read actions. Existing service and
screen integrations remain in place where they already match the contract.

## Authentication and security

The audited authentication implementation was retained: access tokens stay in
memory; refresh tokens use react-native-keychain with device-local protection.
Legacy plaintext auth storage is removed. Session bootstrap rotates the saved
refresh token, the session manager coordinates concurrent refresh requests,
and Zustand follows session establishment/expiry. Logout clears local tokens
and React Query state even when backend revocation fails. Transient network
failures during refresh preserve the secure token for later recovery.

Customer and mobile-admin navigation remain role-separated. The Next.js admin
session mechanism is independent and unchanged. Customer writes derive
ownership from JWT/backend checks, with no customerId in complaint submission.

This phase additionally sanitizes 5xx errors in the shared mobile error adapter:
raw server messages/details are omitted while the backend code and request ID
remain available. No secrets or payment gateway credentials were added.

## Mock removal and unsupported capabilities

Sample Visa/JazzCash/bank methods now live only in the mock billing service.
The live service exposes no configured saved methods and rejects attempts to
initiate a payment through an unknown method. The screen displays the existing
EmptyState; payment history/status/invoices remain available. The existing
`/payments/initiate` adapter is retained, but no gateway or fake payment success
was implemented in this phase.

Reusable mock repositories and the explicit mock build remain for tests/demos.
`npm run android:mock` and `android:mock:all-architectures` preserve those entry
points. Production/staging continue using live services. Existing live-mode
network health, speed-test, diagnostic and personalization guards continue to
report unavailable capabilities instead of generating measurements. Notification
preferences and mark-all remain unsupported because no contracts exist. No
Socket.io layer was added.

## State, errors and performance

- Current bill and invoice list share React Query's cached invoice request.
- The payment history screen uses an infinite query with five-invoice batches,
  bounded parallel requests, a load-more/retry control and pull-to-refresh.
  Loaded payments are sorted by date. Invoice queries remain cached for 30
  seconds, including across payment pages.
- Existing profile/package/subscription caches and mutation invalidation remain.
  Complaint creation invalidates complaint lists/details/dashboard queries.
  Logout clears queries to prevent cross-account cache reuse.
- No-current-invoice is distinguished from service failure with an EmptyState.
  Parent profile failures no longer leave dependent billing/history/invoice
  screens permanently showing loading skeletons.
- Home uses the existing OfflineBanner for network failures and retries its
  queries. Existing loading, empty and error components/styles are reused.

The invoice and complaint endpoints return whole arrays. Payment batching is
client-side pagination of the invoice fan-out, not a server cursor. The initial
invoice list still downloads in full; a single invoice's payment list also has
no cursor. Truly bounded large-history transfer requires a future backend
contract change, which is outside the phase lock. Notifications retain the
backend's existing 100-item cap.

## Run and verification

Start PostgreSQL/Redis and the configured NestJS API, then run Metro and
`npm run android`. The Android emulator uses `http://10.0.2.2:4000/api/v1`; the
iOS simulator uses `http://localhost:4000/api/v1`. Existing iOS Debug already
selects development-live. Physical-device networking needs a reachable backend
configuration or equivalent emulator/device forwarding. Staging/production use
the existing HTTPS environment URLs; their availability is not established here.

Verification commands:

```sh
npm run typecheck
npm run lint
npm test -- --runInBand
cd android
./gradlew assembleDevelopmentLiveDebug -PreactNativeArchitectures=arm64-v8a --no-daemon
```

The Android command builds the live debug APK for arm64-v8a and requires Metro
for JavaScript; it is not a signed production release. Output:
`android/app/build/outputs/apk/developmentLive/debug/app-developmentLive-debug.apk`.

Tests cover existing auth login/OTP/refresh/restoration/logout, customer profile,
package/subscription APIs, billing/payment APIs, complaint creation/history and
notification contracts. New regressions cover shared invoice queries, bounded
payment batches, no sample live payment methods, empty invoices and sanitized
server errors. Service tests use fixtures/doubles; a real backend/device
end-to-end run and production signing are not claimed.

## Remaining blockers

- Live acceptance requires a provisioned backend and a customer account; no
  database credentials, production customer records or device session were used.
- Requested convenience aliases are absent; canonical routes above are used.
- Full server pagination for customer histories requires a separately approved
  API change. Client payment batches cannot supply missing backend cursors.
- Gateway, live network telemetry, notification preferences, and real-time
  updates remain outside the available contracts/current phase.

Phase 4.6 has not started and requires approval.

## Phase 4.5 file inventory

The following list excludes the staged, frozen Phase 4.4 admin changes.

- `README.md`
- `__tests__/billing-payment-query.test.ts`
- `__tests__/complaint-technician-workorder-api.test.ts`
- `__tests__/mobile-live-gap-closure.test.ts`
- `docs/mobile-backend-integration.md`
- `package.json`
- `src/features/billing/screens/BillingCenterScreen.tsx`
- `src/features/billing/screens/InvoiceScreen.tsx`
- `src/features/billing/screens/PaymentHistoryScreen.tsx`
- `src/features/billing/screens/PaymentMethodsScreen.tsx`
- `src/features/customer/screens/CustomerHomeScreen.tsx`
- `src/services/api/apiError.ts`
- `src/services/api/complaint/complaint.live.service.ts`
- `src/services/billing/billing.mock.service.ts`
- `src/services/billing/billingQueries.ts`
- `src/services/billing/billingServiceFactory.ts`

## Final verification results

- TypeScript: passed (`npm run typecheck`).
- ESLint: passed (`npm run lint`).
- Jest: 58 suites, 346 tests passed; no failures or snapshots.
- Android: `assembleDevelopmentLiveDebug` for arm64-v8a passed; 298 actionable
  tasks, 35 executed and 263 up-to-date. Initial Gradle cache sandbox denial
  was resolved with approved cache access. Existing Gradle deprecation warnings
  did not fail the build.
- Git whitespace check passed. Frozen admin/backend files have no unstaged
  changes from this phase.

This is ready for code review. Live customer/device acceptance and the missing
server-side history pagination remain as described above.

## Customer card checkout

Live builds now offer a card method when `GET /checkout/config` reports
checkout as enabled (server `PAYMENT_PROVIDER=stripe` plus
`PAYMENT_PUBLISHABLE_KEY`). Paying calls `POST /checkout/invoices/:id`, opens
Stripe's native PaymentSheet (`@stripe/stripe-react-native`, pinned to 0.80.0)
with the returned client secret, then polls `GET /payments/:id` briefly. The
receipt shows "completed" once the verified webhook has settled the payment, or
"pending" if settlement takes longer. Closing the sheet charges nothing, and a
second attempt resumes the same pending payment. Card data never reaches AIRMAX
servers.

Native setup still required before a device build:

- iOS: run `bundle exec pod install` in `ios/` to add the Stripe pods.
- Redirect-based payment methods need a `returnURL` deep link scheme, which is
  not configured yet; card payments do not need it.
- The Stripe SDK's own test matrix targets React Native 0.81; build and run the
  sheet on both platforms against Stripe test mode before release.
