# AIRMAX artifact foundation

## Purpose and boundary

The `Artifact Foundation` workflow creates internal, non-production foundation
bundles and their release evidence. It is separate from pull-request CI and can
only be started manually from `main`.

The workflow does not deploy, publish to a registry or release, access signing
credentials, submit mobile applications, or run database migrations. Every
manifest produced by this phase records:

- `externalPublished: false`;
- `productionSigningUsed: false`;
- `deployable: false`;
- `productionReady: false` for every component artifact.

These values are safety assertions, not operator-configurable workflow inputs.

## Artifact matrix

The machine-readable contract is
[`release/artifact-matrix.json`](../release/artifact-matrix.json). The release
manifest contract is
[`release/release-manifest.schema.json`](../release/release-manifest.schema.json).
Release identity, approval, promotion, communication, and rollback governance
are defined by the [release management foundation](release-management.md).

| Component | Foundation output                                                                                    | Configuration                                                 | Signing              | Production use |
| --------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------- | -------------- |
| Backend   | Runtime `.tar.gz` with compiled output, production dependencies, Prisma client and schema/migrations | Runtime-configured                                            | Not applicable       | Prohibited     |
| Admin     | Next.js server `.tar.gz` with build and production dependencies                                      | Runtime-configured; build uses a non-routable example API URL | Not applicable       | Prohibited     |
| Android   | `stagingRelease` APK                                                                                 | Staging                                                       | Development key only | Prohibited     |
| iOS       | Release simulator `.app` in `.tar.gz`                                                                | Simulator                                                     | Explicitly unsigned  | Prohibited     |
| SBOM      | Four `*.cdx.json` files                                                                              | CycloneDX 1.6                                                 | Not applicable       | Evidence only  |
| Checksums | `SHA256SUMS`                                                                                         | SHA-256                                                       | Not applicable       | Evidence only  |
| Manifest  | `release-manifest.json`                                                                              | Sanitized JSON                                                | Not applicable       | Evidence only  |

Production Android AAB and iOS archive/IPA outputs remain blocked until their
separate signing, store, identity, and approval foundations exist.

## Ownership

Roles are defined without assigning personal identities:

- release owner — approves the source SHA and release evidence;
- backend release owner — owns backend packaging and runtime compatibility;
- admin release owner — owns Next.js packaging and runtime compatibility;
- mobile release owner — owns native versioning, signing and store readiness;
- security owner — approves SBOM, integrity and signing controls;
- storage owner — owns future authoritative retention and access controls.

The workflow does not grant any of these roles or create a production approval.

## Artifact identity

Component filenames contain:

1. the current package version;
2. the first 12 characters of the full Git SHA;
3. the GitHub Actions run ID;
4. the workflow run attempt.

The release manifest retains the full 40-character SHA, source ref, repository,
workflow, run identifiers and build timestamp. GitHub upload names contain the
full SHA and run identifiers, and overwrite is disabled.

Schema version 2 also records a non-authoritative foundation release ID and
explicitly records `tag: null`, `approvalState: not-requested`,
`state: not-promoted`, and rollback `state: not-assessed`. These values prevent
foundation evidence from being mistaken for an approved release.

## SBOM coverage

The repository generator emits CycloneDX 1.6 JSON without introducing a new
runtime dependency:

- backend and admin inventories come from their npm v3 lockfiles;
- Android includes the mobile npm inventory and pinned Android toolchain;
- iOS includes mobile npm, CocoaPods and Ruby gem lock inventories.

The Android SBOM explicitly records that a fully resolved Gradle dependency
graph remains pending. It must not be represented as complete until Gradle
dependency locking or an approved native SBOM generator is added.

## Internal workflow sequence

```text
manual dispatch from main
-> artifact policy tests
-> Linux component builds and SBOM generation
-> unsigned iOS simulator build
-> digest-enforced internal download
-> sanitized manifest and SHA256SUMS
-> local verification
-> 14-day internal GitHub Actions retention
```

External registry, release, package, Play Console and App Store publication are
not part of this sequence.

## Local tooling

Policy and fixture validation do not build application artifacts:

```bash
npm run artifact:policy
npm run test:artifacts
```

Generate local SBOMs under ignored build output:

```bash
npm run artifact:sbom
```

After assembling an approved local fixture under
`build/artifacts/release-evidence/files`:

```bash
npm run artifact:manifest
npm run artifact:verify
```

Generated `build/` content is ignored and must not be committed.

## Remaining production decisions

- authoritative registry/storage provider;
- retention, legal hold and deletion policy;
- backend and admin production packaging target;
- production artifact vulnerability and malware scanning;
- provenance/signature mechanism;
- Android key custody and Play Console delivery;
- iOS identity, certificates, profiles and App Store Connect delivery;
- production rollback compatibility and rehearsal.
