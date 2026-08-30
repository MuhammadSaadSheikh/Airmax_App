# AIRMAX environment promotion lifecycle

## Principle

Promotion advances verified release evidence between environments. It must not
silently rebuild source or substitute artifacts. Environment configuration and
secrets remain external to artifacts and release manifests.

## Lifecycle

`development -> candidate -> staging -> production-approved -> production -> observed -> closed`

`rejected`, `superseded`, and `rolled-back` are terminal or corrective states.

## Backend and admin

The target model is build once and promote the same immutable artifact digest.
Each environment record must identify:

- release ID, source SHA, and artifact-set digest;
- source and target environment;
- configuration revision reference without secret values;
- approval/change record ID;
- executor role and timestamp;
- preflight, health, smoke-test, and observation evidence;
- rollback predecessor and decision thresholds.

Rebuilding between staging and production creates a new artifact set and
requires renewed verification and approval.

## Android and iOS

Mobile binaries must originate from the same approved release tag, but platform
signing and store packaging are separate controlled build operations. A staging
APK or unsigned simulator application is never promoted as a production mobile
artifact.

Production mobile promotion requires separate future approval for:

- application identifiers and store ownership;
- signing credentials and protected signing environments;
- monotonic build-number allocation;
- signed AAB/archive/IPA verification;
- store submission and phased-rollout governance;
- compatibility with supported backend and older mobile clients.

## Environment gates

### Candidate to staging

- immutable identity and checksums verified;
- foundation CI and artifact evidence complete;
- staging configuration approved;
- test data and access boundaries confirmed;
- rollback target identified.

### Staging to production approval

- QA and UAT complete;
- security and known-risk decisions complete;
- database/backup/recovery evidence linked when applicable;
- operational health, monitoring, incident, and communication plans ready;
- exact artifact set unchanged.

### Production execution

- final Release Manager go/no-go;
- protected production gate;
- maintenance window and on-call ownership active;
- post-deployment validation and observation window defined.

## Current status

No promotion workflow or production gate is created by this phase. Current
artifact outputs remain non-deployable and cannot enter this lifecycle beyond
foundation verification.
