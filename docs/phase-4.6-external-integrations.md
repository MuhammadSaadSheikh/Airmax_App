# Phase 4.6 external services review

Status: integration layer implemented and locally verified; production enablement remains blocked by the deployment prerequisites below. Phase 5 has not started.

## 1. Audit and integration summary

Before this phase, payments supported pending customer records, administrative confirmation, transactional invoice updates, refunds, and idempotency, but did not call a gateway. Authentication already generated cryptographically random SMS OTPs, stored keyed hashes in Redis with a five-minute expiry, enforced cooldown and five verification attempts, and atomically consumed challenges. Its delivery token resolved to an unavailable adapter. Notifications had persisted records and a Socket.io gateway, without a push provider. No email/SMS or S3 adapter existed. MikroTik remains outside this phase.

The new `ExternalModule` provides interface → service → vendor adapter boundaries. Every provider defaults to disabled and fails closed. Existing payment DTOs, authentication logic, mobile integration, customer workflows, and admin integration remain unchanged. The only authentication change is dependency registration for the existing OTP delivery token. Existing staged Phase 4.5 changes were preserved.

## 2. Providers added

| Capability        | Adapter                       | Implementation reference                                                                                                               |
| ----------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Payments          | Stripe SDK                    | [Payment Intents](https://docs.stripe.com/payments/payment-intents), [signed raw webhooks](https://docs.stripe.com/webhooks/signature) |
| SMS / SMS OTP     | Twilio API key authentication | [Messages API](https://www.twilio.com/docs/messaging/api/message-resource)                                                             |
| Email / email OTP | Resend                        | [Send email](https://resend.com/docs/api-reference/emails/send-email)                                                                  |
| Push              | OneSignal external user IDs   | [Create message](https://documentation.onesignal.com/reference/create-message)                                                         |
| Storage           | AWS SDK v3 S3                 | [S3 examples](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html)                      |

Provider selection is an initial implementation choice, not evidence of a provisioned account or local merchant eligibility. No paid vendor operations were performed.

## 3. Services and behavior

- `ExternalPaymentService`: creates an intent for an existing pending AIRMAX payment using the database amount and configured currency; uses deterministic creation/refund idempotency keys; retrieves already-linked intents on retries. Stores only the provider reference and attempt history, not client secrets. Refund initiation waits for a webhook before changing the record.
- `WebhookService`: verifies Stripe signatures against preserved raw bytes, retrieves authoritative payment state, checks reference ownership, amount and currency, and applies the result in a transaction. Database advisory locks and a durable receipt table suppress duplicate events across replicas. Receipt and business mutations commit together. Successful payment updates the invoice and activates an eligible PENDING subscription. Cancelled, suspended, future-starting, and expired subscriptions are not automatically activated. Existing paid invoice semantics are preserved on refund.
- Stripe `payment_intent.payment_failed` is a retriable attempt, not terminal cancellation. It is recorded in the webhook receipt ledger without prematurely failing the AIRMAX payment. Cancelled intents map to FAILED. Full `charge.refunded` events map to REFUNDED; partial refunds are outside the existing full-refund contract. Out-of-order refunds before settlement return a retryable non-2xx result.
- `ExternalOtpDeliveryProvider`: plugs Twilio into existing SMS authentication challenges without changing their generation or verification. `EmailOtpService` offers a separate internal email verification challenge using Redis, keyed hashes, five-minute TTL, cooldown, five attempts, and atomic consumption. It never issues a session or adds an email login endpoint. Failed email deliveries remove the challenge and retain cooldown.
- `CommunicationService`: plain-text invoice, payment confirmation, account update, service alert, and payment reminder templates, with required values and size checks. OTP uses its dedicated delivery adapter.
- `ExternalNotificationService`: an event consumer entry point for billing, complaint and service messages. Persists the notification before sending push, binds event identity to stored recipient/content, and supplies the event UUID as the push idempotency key. Failures propagate for caller retry. This is not a background delivery worker.
- `StorageService`: upload, signed download and delete for documents, invoices, complaint attachments and reports. Internal callers must derive the owner from their authorized context. Validates a 10 MiB maximum, PDF/PNG/JPEG signatures and MIME agreement; generates object names and rejects foreign-owner/path traversal keys. Downloads expire in five minutes and force attachment disposition. Uploads request encryption without public ACLs. Signature checks do not constitute full format parsing or malware scanning.

Communication, notification, storage and email OTP services are exported for authorized backend callers. They do not introduce new customer endpoints, automatically send messages from frozen workflows, or change existing Socket.io behavior. Kafka and a notification retry/outbox worker remain future integrations.

## 4. Environment configuration

`server/.env.example` contains names and disabled/empty defaults only. Production retains the existing environment/secret injection mechanism.

| Selector           | Value to enable | Required configuration                                                |
| ------------------ | --------------- | --------------------------------------------------------------------- |
| `PAYMENT_PROVIDER` | `stripe`        | `PAYMENT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_CURRENCY`        |
| `OTP_PROVIDER`     | `twilio`        | `OTP_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `SMS_FROM` |
| `SMS_PROVIDER`     | `twilio`        | `SMS_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `SMS_FROM` |
| `EMAIL_PROVIDER`   | `resend`        | `EMAIL_API_KEY`, `EMAIL_FROM`                                         |
| `PUSH_PROVIDER`    | `onesignal`     | `PUSH_API_KEY`, `ONESIGNAL_APP_ID`                                    |
| `STORAGE_PROVIDER` | `s3`            | `AWS_BUCKET`, `AWS_REGION`                                            |

Optional explicit S3 credentials: `AWS_ACCESS_KEY` and `AWS_SECRET_KEY` together, plus `AWS_SESSION_TOKEN` for temporary credentials. Prefer workload IAM roles and the AWS default credential chain. Twilio's `*_API_KEY` values are API key secrets; `TWILIO_API_KEY_SID` is their corresponding key SID (use matching credentials for both SMS and OTP).

Supported initial payment currencies are PKR, USD, EUR and GBP, all with two decimal places. Unknown selectors, missing enabled-provider variables, example credentials, partial explicit AWS credentials and unsupported currencies fail startup validation. Existing `OTP_PEPPER` protects email challenge hashes.

## 5. Additive API changes

Existing API paths and envelopes are unchanged. New paths under `/api/v1`:

| Method / path                            | Authorization                 | Behavior                                                                                                                                                   |
| ---------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /integrations/payments/:id/create` | ADMIN JWT                     | Creates/retrieves provider intent for an existing pending payment; returns payment ID, provider reference and client secret for trusted checkout handling. |
| `POST /integrations/payments/:id/refund` | ADMIN JWT                     | Requests a full provider refund; returns pending until webhook confirmation.                                                                               |
| `POST /integrations/webhooks/stripe`     | Stripe signature, no user JWT | Returns HTTP 200 after committed processing, duplicate recognition or intentional ignore. Invalid or temporarily unprocessable events return non-2xx.      |

Routes use throttling (120 requests/minute per process/IP under current defaults). Deployments should also apply distributed ingress limits. Webhooks require JSON and exact raw bytes; bootstrap retains the existing body limits and adds raw-body preservation. No storage, arbitrary-recipient communication, or email OTP HTTP routes were exposed.

## 6. Security and deployment

Apply `20260908000000_external_webhook_events` through the existing reviewed database deployment process before enabling Stripe. No production database was changed. Webhook receipts retain only event ID, provider/type, payment ID, outcome and timestamp. Raw payloads, OTP codes, recipients, credentials and vendor error bodies are not logged by the integration layer. HTTP adapters use fixed HTTPS destinations, reject redirects, set timeouts and return sanitized 503 errors. Stripe and S3 use bounded SDK retries; SMS/email sends are not blindly retried after uncertain delivery.

Configure the Stripe endpoint for `payment_intent.succeeded`, `payment_intent.canceled`, `payment_intent.payment_failed`, and `charge.refunded`. Use the secret specific to that endpoint and environment. Keep test and production accounts separate. Retry deliveries after transient errors; reconcile gateway intents that were created successfully but whose database linkage failed. Provider idempotency retention is finite, so do not blindly replay unresolved creation requests after that window; reconcile them first. Existing administrative manual confirmation/refund routes remain available by phase lock; operators must use the provider routes for gateway-managed payments to avoid inconsistent offline bookkeeping.

Provision a private S3 bucket with public access blocked, least-privilege object permissions, HTTPS-only policy and an appropriate lifecycle/retention policy. No bucket or IAM policy was deployed. OneSignal needs existing external-user-ID/device registration; this phase does not modify the mobile app to register devices.

## 7. Verification

- TypeScript: passed.
- ESLint: passed.
- Nest build: passed.
- Prisma schema validation and client generation: passed.
- Backend suite: 136 tests passed, including 17 external integration tests.
- External tests exercise provider requests with fakes, real SDK webhook signing/verification and S3 URL signing, configuration, idempotency, state mapping, duplicates, mismatches, refund ordering, storage validation, email OTP failure cleanup and verification delegation, notifications, and Nest module dependency resolution.
- No live gateway/SMS/email/push/S3 calls or PostgreSQL/Redis integration tests were performed. Database mocks do not prove real locking, rollback or concurrent delivery behavior; deployment rehearsal must exercise these with real infrastructure.
- `npm audit`: 5 findings (4 high, 1 moderate) in Prisma/config/deepmerge-ts, fast-uri and qs. These are in pre-existing dependency families, not the new Stripe/AWS SDKs. Broad dependency remediation was not performed under the frozen-phase scope.

## 8. Files changed

- New: `server/src/integrations/external/` — provider interfaces/tokens, config, HTTP wrapper, communication/OTP, email challenge, Stripe, S3/storage, notification, payment, webhook, controllers and module.
- New: `server/test/external-integrations.test.js`.
- New: `server/prisma/migrations/20260908000000_external_webhook_events/migration.sql`.
- Updated: `server/prisma/schema.prisma`, `server/src/auth/auth.module.ts`, `server/src/main.ts`, `server/.env.example`, `server/package.json`, `server/package-lock.json`.
- New: this review document. No existing mobile/admin source was edited in this phase.

## 9. Remaining blockers and review boundary

Production readiness requires vendor account/merchant approval and credentials, verified email/SMS sender setup, mobile push identity registration, private S3/IAM provisioning, migration deployment, reachable webhook registration and live sandbox/replay/concurrency tests. Automatic billing/complaint message dispatch and customer checkout/device-registration UX require separately approved extensions to frozen workflows. Current exported services support those future callers but do not claim those end-to-end experiences are enabled. The dependency audit findings also require review before production rollout.

Stop at Phase 4.6 for approval. Do not start Phase 5.
