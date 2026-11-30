# AIRMAX API contract

This document is the Phase 4.3 contract authority for `/api/v1`. Controllers
return domain DTOs; the global HTTP interceptor owns the envelope.

## Response envelope

Successful JSON response:

```json
{
  "data": {},
  "meta": {
    "requestId": "request-id",
    "generatedAt": "2026-09-03T00:00:00.000Z"
  },
  "errors": []
}
```

Cursor-paginated responses place the resource array in `data` and add
`meta.pagination` with `nextCursor` and `hasMore`. Clients pass the opaque value
back as `?cursor=...`; `limit` defaults to 25 and is bounded to 1–100.

Error response:

```json
{
  "data": null,
  "meta": {
    "requestId": "request-id",
    "generatedAt": "2026-09-03T00:00:00.000Z"
  },
  "errors": [
    { "code": "VALIDATION_ERROR", "message": "Request validation failed" }
  ]
}
```

`204` and downloadable file responses are not enveloped. Common errors are
400 validation/invalid cursor, 401 missing or invalid access token, 403 role or
ownership denial, 404 missing resource, 409 lifecycle or uniqueness conflict,
429 authentication rate limit, and 503 infrastructure failure. Unexpected and
database errors are sanitized and correlated through `meta.requestId`.

## Authentication

| Method | Route              | Access            | Request DTO     | Response data                               | Specific errors                          |
| ------ | ------------------ | ----------------- | --------------- | ------------------------------------------- | ---------------------------------------- |
| POST   | `/auth/login`      | Public, throttled | `LoginDto`      | `{accessToken, refreshToken, user}`         | 401 invalid credentials/inactive account |
| POST   | `/auth/register`   | Public, throttled | `RegisterDto`   | `{user}`; account is pending                | 409 duplicate identity                   |
| POST   | `/auth/otp`        | Public, throttled | `OtpRequestDto` | `{challengeId}`                             | 429 cooldown; 503 provider unavailable   |
| POST   | `/auth/otp/verify` | Public, throttled | `OtpVerifyDto`  | `{accessToken, refreshToken, user}`         | 401 invalid/expired OTP                  |
| POST   | `/auth/refresh`    | Public, throttled | `RefreshDto`    | Rotated `{accessToken, refreshToken, user}` | 401 invalid, expired, or replayed token  |
| POST   | `/auth/logout`     | Public, throttled | `LogoutDto`     | 204                                         | Idempotent                               |

Access tokens are Bearer tokens. Session users expose only id, name, phone,
email, role, and status. Access and refresh token types, issuer, audience, role,
and expiry are verified independently. Refresh-token hashes are stored in
PostgreSQL and rotated on use.

## Users and customers

| Method | Route                   | Access                        | Request DTO               | Response data            | Specific errors                            |
| ------ | ----------------------- | ----------------------------- | ------------------------- | ------------------------ | ------------------------------------------ |
| GET    | `/users`                | Admin                         | `search?`                 | Sanitized user summaries | 403 non-admin                              |
| GET    | `/users/me`             | Authenticated                 | —                         | `UserDetailResponseDto`  | 404 user                                   |
| GET    | `/users/:id`            | Admin                         | ID path                   | `UserDetailResponseDto`  | 404 user                                   |
| PATCH  | `/users/:id/status`     | Admin                         | `ChangeUserStatusDto`     | `UserDetailResponseDto`  | 403 own account; 404 user                  |
| POST   | `/customers`            | Admin                         | `CreateCustomerDto`       | `CustomerResponseDto`    | 404 user; 409 identity/profile conflict    |
| GET    | `/customers/me`         | Customer or admin owner rules | —                         | `CustomerResponseDto`    | 404 profile                                |
| GET    | `/customers/:id`        | Admin or owning customer      | UUID path                 | `CustomerResponseDto`    | 403 ownership; 404 customer                |
| PATCH  | `/customers/:id`        | Admin or owning customer      | `UpdateCustomerDto`       | `CustomerResponseDto`    | 403 ownership or restricted field; 404/409 |
| PATCH  | `/customers/:id/status` | Admin                         | `ChangeCustomerStatusDto` | `CustomerResponseDto`    | 403 non-admin; 404 customer                |

Registration creates `PENDING` users, which cannot sign in. An administrator
activates them with `PATCH /users/:id/status` (`status`, optional `reason`).
Every change writes an `AuditLog` row with the request ID; moving a user to any
non-`ACTIVE` status also revokes their refresh tokens. Administrators cannot
change their own status. The first administrator is created once with
`npm run admin:bootstrap` (see `.env.example`), which refuses to run when any
`ADMIN` user exists.

On `PATCH /customers/:id`, customers may change only `name`, `billingAddress`
and `serviceAddress`. `accountNumber`, `cnic`, `connectionId` and
`installationDate` are admin-only; a customer request containing any of them is
rejected with 403 and nothing is written.

## Packages and subscriptions

| Method | Route                          | Access                   | Request DTO                    | Response data                             | Specific errors                                          |
| ------ | ------------------------------ | ------------------------ | ------------------------------ | ----------------------------------------- | -------------------------------------------------------- |
| GET    | `/packages`                    | Authenticated            | —                              | Active packages; admins also see inactive | 401                                                      |
| GET    | `/packages/:id`                | Authenticated            | UUID path                      | `PackageResponseDto`                      | 404 package                                              |
| POST   | `/packages`                    | Admin                    | `CreatePackageDto`             | `PackageResponseDto`                      | 409 duplicate name                                       |
| PATCH  | `/packages/:id`                | Admin                    | `UpdatePackageDto`             | `PackageResponseDto`                      | 404/409                                                  |
| PATCH  | `/packages/:id/activate`       | Admin                    | —                              | `PackageResponseDto`                      | 404 package                                              |
| PATCH  | `/packages/:id/deactivate`     | Admin                    | —                              | `PackageResponseDto`                      | 404 package                                              |
| POST   | `/subscriptions`               | Admin or owning customer | `CreateSubscriptionDto`        | `SubscriptionResponseDto`                 | 403 ownership; 404 dependencies; 409 active subscription |
| GET    | `/subscriptions/:id`           | Admin or owning customer | UUID path                      | `SubscriptionResponseDto`                 | 403/404                                                  |
| GET    | `/customers/:id/subscriptions` | Admin or owning customer | UUID path                      | Subscription DTO array                    | 403/404                                                  |
| PATCH  | `/subscriptions/:id/package`   | Admin or owning customer | `ChangeSubscriptionPackageDto` | `SubscriptionResponseDto`                 | 403/404/409                                              |
| PATCH  | `/subscriptions/:id/cancel`    | Admin or owning customer | `CancelSubscriptionDto`        | `SubscriptionResponseDto`                 | 403/404/409                                              |
| PATCH  | `/subscriptions/:id/activate`  | Admin                    | —                              | `SubscriptionResponseDto`                 | 403/404/409                                              |

## Billing and payments

| Method | Route                     | Access                   | Request DTO                              | Response data                                                                           | Specific errors                                                                                            |
| ------ | ------------------------- | ------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| GET    | `/invoices/:id`           | Admin or owning customer | UUID path                                | `InvoiceResponseDto`                                                                    | 403/404                                                                                                    |
| GET    | `/customers/:id/invoices` | Admin or owning customer | UUID path; optional `limit`/`cursor`     | Invoice DTO array, or a cursor page when `limit`/`cursor` is sent                       | 403/404                                                                                                    |
| POST   | `/invoices`               | Admin                    | `CreateInvoiceDto`                       | `InvoiceResponseDto`                                                                    | 404 dependencies; 409 invalid period/state                                                                 |
| PATCH  | `/invoices/:id/status`    | Admin                    | `UpdateInvoiceStatusDto`                 | `InvoiceResponseDto`                                                                    | 404/409                                                                                                    |
| PATCH  | `/invoices/:id/cancel`    | Admin                    | `CancelInvoiceDto`                       | `InvoiceResponseDto`                                                                    | 404/409                                                                                                    |
| POST   | `/payments/initiate`      | Customer                 | `InitiatePaymentDto` + `Idempotency-Key` | `PaymentResponseDto`                                                                    | 400 missing key; 403 ownership; 404 invoice; 409 invoice state                                             |
| GET    | `/payments/:id`           | Admin or owning customer | UUID path                                | `PaymentResponseDto`                                                                    | 403/404                                                                                                    |
| GET    | `/invoices/:id/payments`  | Admin or owning customer | UUID path                                | Payment DTO array                                                                       | 403/404                                                                                                    |
| POST   | `/payments`               | Admin                    | `CreatePaymentDto` + `Idempotency-Key`   | `PaymentResponseDto`                                                                    | 400 missing key; 404/409                                                                                   |
| POST   | `/payments/:id/confirm`   | Admin                    | `ConfirmPaymentDto`                      | `PaymentResponseDto`                                                                    | 404/409                                                                                                    |
| PATCH  | `/payments/:id/refund`    | Admin                    | `RefundPaymentDto`                       | `PaymentResponseDto`                                                                    | 404/409                                                                                                    |
| GET    | `/checkout/config`        | Authenticated            | —                                        | `{ enabled, provider?, publishableKey?, currency?, merchantDisplayName? }`              | —                                                                                                          |
| POST   | `/checkout/invoices/:id`  | Customer                 | UUID path                                | `{ paymentId, invoiceId, clientSecret, publishableKey, currency, merchantDisplayName }` | 403 ownership; 404 invoice; 409 invoice state or non-checkout pending payment; 503 checkout not configured |

Customer checkout is enabled only when `PAYMENT_PROVIDER=stripe` and
`PAYMENT_PUBLISHABLE_KEY` is set. `POST /checkout/invoices/:id` creates a
`STRIPE_CARD` pending payment for the invoice (or resumes the existing one, so a
customer can retry after closing the payment sheet), creates or reuses the
Stripe PaymentIntent, and returns its client secret for the mobile payment
sheet. The payment becomes `SUCCESS` and the invoice `PAID` only through the
verified `payment_intent.succeeded` webhook; the client is never trusted to
report success.

## Complaints and field service

| Method | Route                               | Access                   | Request DTO                                             | Response data                            | Specific errors                            |
| ------ | ----------------------------------- | ------------------------ | ------------------------------------------------------- | ---------------------------------------- | ------------------------------------------ |
| POST   | `/complaints`                       | Authenticated            | `CreateComplaintDto`; customer ownership comes from JWT | `ComplaintResponseDto`                   | 403 supplied ownership; 404 profile        |
| GET    | `/complaints/my`                    | Customer                 | Optional `limit`/`cursor`                               | Complaint DTO array, or a cursor page    | 403 admin/non-customer; 404 profile        |
| GET    | `/complaints/:id`                   | Admin or owning customer | UUID path                                               | `ComplaintResponseDto`                   | 403/404                                    |
| GET    | `/customers/:id/complaints`         | Admin or owning customer | UUID path                                               | Complaint DTO array                      | 403/404                                    |
| GET    | `/complaints/:id/technician`        | Admin or owning customer | UUID path                                               | Customer-safe technician DTO             | 403/404                                    |
| PATCH  | `/complaints/:id/status`            | Admin                    | `UpdateComplaintStatusDto`                              | `ComplaintResponseDto`                   | 404/409 invalid transition                 |
| POST   | `/complaints/:id/assign-technician` | Admin                    | `AssignTechnicianDto`                                   | `ComplaintResponseDto`                   | 404/409 availability/workflow              |
| GET    | `/technicians`                      | Admin                    | —                                                       | Technician DTO array                     | 403                                        |
| GET    | `/technicians/:id`                  | Admin                    | UUID path                                               | `TechnicianResponseDto`                  | 404                                        |
| PATCH  | `/technicians/:id/status`           | Admin                    | `UpdateTechnicianStatusDto`                             | `TechnicianResponseDto`                  | 404/409 active workload                    |
| GET    | `/technicians/work-orders`          | Admin                    | `CursorPageQueryDto`                                    | Paginated work-order summaries           | 400 cursor/limit                           |
| GET    | `/work-orders`                      | Admin                    | `CursorPageQueryDto`                                    | Paginated work-order summaries           | 400 cursor/limit                           |
| GET    | `/work-orders/:id`                  | Admin or owning customer | UUID path                                               | Customer-safe `WorkOrderReadResponseDto` | 403/404                                    |
| PATCH  | `/work-orders/:id/status`           | Admin                    | `UpdateWorkOrderStatusDto`                              | `WorkOrderResponseDto`                   | 400 unsupported status; 404/409 transition |
| PATCH  | `/work-orders/:id/accept`           | Admin                    | `WorkOrderActionDto`                                    | `WorkOrderResponseDto`                   | 404/409 transition                         |
| PATCH  | `/work-orders/:id/start`            | Admin                    | `WorkOrderActionDto`                                    | `WorkOrderResponseDto`                   | 404/409 transition                         |
| PATCH  | `/work-orders/:id/complete`         | Admin                    | `WorkOrderActionDto`                                    | `WorkOrderResponseDto`                   | 404/409 transition                         |
| PATCH  | `/work-orders/:id/cancel`           | Admin                    | `WorkOrderActionDto`                                    | `WorkOrderResponseDto`                   | 404/409 terminal state                     |

The generic status route delegates to the same frozen `ASSIGNED → ACCEPTED →
IN_PROGRESS → COMPLETED` transition methods. The current identity schema has no
technician login role, so technician catalogue and queue routes remain
admin-authorized until a separate identity phase is approved.

## Admin contract

Every `/admin/*` endpoint requires both `JwtAuthGuard`, `RolesGuard`, and the
`ADMIN` role. Lists accept `CursorPageQueryDto` and return cursor metadata.

| Method | Route                           | Request DTO                                                  | Response data                                                                | Specific errors         |
| ------ | ------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------- |
| GET    | `/admin/customers`              | Cursor query                                                 | `AdminCustomerResponseDto[]`                                                 | 400 cursor/limit        |
| GET    | `/admin/customers/:id`          | UUID path                                                    | `AdminCustomerResponseDto`                                                   | 404 customer            |
| GET    | `/admin/packages`               | Cursor query                                                 | `AdminPackageResponseDto[]`                                                  | 400 cursor/limit        |
| POST   | `/admin/packages`               | `CreatePackageDto`                                           | `PackageResponseDto`                                                         | 409 duplicate name      |
| PATCH  | `/admin/packages/:id`           | `UpdatePackageDto`                                           | `PackageResponseDto`                                                         | 404/409                 |
| GET    | `/admin/subscriptions`          | Cursor query                                                 | `AdminSubscriptionResponseDto[]`                                             | 400 cursor/limit        |
| GET    | `/admin/payments`               | Cursor query                                                 | `AdminPaymentResponseDto[]`                                                  | 400 cursor/limit        |
| GET    | `/admin/complaints`             | Cursor query                                                 | `AdminComplaintResponseDto[]`                                                | 400 cursor/limit        |
| GET    | `/admin/complaints/:id`         | UUID path                                                    | `ComplaintResponseDto`                                                       | 404 complaint           |
| PATCH  | `/admin/complaints/:id/status`  | `UpdateComplaintStatusDto`                                   | `ComplaintResponseDto`                                                       | 404/409 transition      |
| GET    | `/admin/audit`                  | Cursor query + `entityType`, `entityId`, `actorId`, `action` | `AdminAuditResponseDto[]` (newest first, with `metadata`)                    | 400 cursor/limit/filter |
| GET    | `/admin/audit/recent`           | —                                                            | Latest 20 `AdminAuditResponseDto`                                            | —                       |
| GET    | `/admin/audit/entity/:type/:id` | Path                                                         | Latest 100 rows for that entity                                              | 400 invalid entity      |
| POST   | `/admin/billing/run`            | —                                                            | `{ skipped, overdue, generated, suspended, restored, provisioningFailures }` | —                       |

Admin customer projections omit CNIC and router details. Paginated payment,
complaint, subscription, and audit summaries omit attempt/history metadata and
other expanded relations. Detail operations continue through their existing
domain services.

## Notifications and reports

| Method | Route                     | Access              | Request DTO | Response data                                                  | Specific errors |
| ------ | ------------------------- | ------------------- | ----------- | -------------------------------------------------------------- | --------------- |
| GET    | `/notifications`          | Authenticated       | —           | Current user's notifications                                   | 401             |
| PATCH  | `/notifications/:id/read` | Authenticated owner | UUID path   | Updated notification                                           | 400 id; 404     |
| PATCH  | `/notifications/read-all` | Authenticated       | —           | 204; marks every unread notification of the caller read        | 401             |
| GET    | `/reports/analytics`      | Admin               | —           | `AnalyticsResponseDto`                                         | 403             |
| GET    | `/reports/foundation`     | Admin               | —           | `{customers, subscriptions, revenue, complaints, technicians}` | 403             |

Foundation definitions: customers and subscriptions are total row counts,
revenue is the sum of paid invoices represented as a decimal string,
complaints is the open complaint count, and technicians is the total technician
count.

## Health

| Method | Route           | Access | Response data                                                            |
| ------ | --------------- | ------ | ------------------------------------------------------------------------ |
| GET    | `/health/live`  | Public | `{status: "alive"}`                                                      |
| GET    | `/health/ready` | Public | Application readiness plus database/Redis state; 503 when either is down |

## Phase 4.3 audit findings and compatibility

All routes above are relative to `/api/v1`. Auth routes are public and throttled;
every other business route requires a Bearer access token. The Access column
specifies the additional role/ownership rule. Body DTOs use global whitelist
validation; unknown properties are rejected. User and notification IDs retain
string parameters; other ID paths use UUID v4 validation. POST operations
return 201 except login, OTP request/verify, and refresh (200) and logout (204).
GET and PATCH operations return 200.

The existing envelope and exception filter already meet the requested
success/error structure. Additional `errors: []` on success and `meta` on
errors preserve mobile adapter behavior. Auth already returns clean
`{accessToken, refreshToken, user}` data. Logout revokes the supplied refresh
token; access tokens remain valid until their 15-minute expiry. Refresh tokens
expire after 30 days. Existing auth lifecycle behavior is retained.

Additive routes: the eleven admin routes above, `GET /complaints/my`,
`GET /technicians/work-orders`, `GET /work-orders`,
`PATCH /work-orders/:id/status`, and `GET /reports/foundation`. Existing
customer complaint reads and accept/start/complete/cancel routes remain.
Package and complaint mutations reuse existing domain services. Existing lists
retain array responses; new admin and work-order lists use cursor pagination.

Known integration limitations under the phase lock:

- The Role enum has ADMIN and CUSTOMER only. Technician queue and status
  operations remain ADMIN-only as in Phase 3F.1. Technician self-service needs
  a separately approved identity and ownership design.
- `src/services/api/apiClient.ts` already unwraps the envelope.
  `admin/lib/api.ts` returns the entire JSON body; its consumers must account
  for the envelope before live integration. No UI files changed.
- `src/services/api/reports.service.ts` expects the richer
  `ReportsFoundationAnalytics` shape with filters and metadata. The explicit
  five-metric foundation contract requested here is a base API, not that full
  analytics contract. Date/region/package filters are not applied.
- `/admin/audit/entity/...` and `/admin/audit/recent` are now implemented.
  POST `/admin/audit` is intentionally not: the server writes every audit row
  itself, and the mobile client no longer posts audit events in live mode.
- Live PostgreSQL/Redis integration and configured OTP delivery require a
  provisioned environment; repository doubles do not establish those results.

These limitations prevent claiming full live-client integration and do not
justify changing frozen UI or workflow code in this phase.
