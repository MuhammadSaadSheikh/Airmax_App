# AIRMAX release management foundation

## Purpose

This policy connects an immutable source revision, verified artifacts, review
evidence, environment promotion, and rollback planning under one release
identity. It defines governance only. It does not create a tag, GitHub release,
deployment, publication, store submission, or production approval.

## Release record

Every future production release must have one sanitized release record that
links:

- the AIRMAX version, immutable tag, full source SHA, and source repository;
- the CI run and build metadata;
- artifact digests, SBOMs, signatures or provenance when available;
- QA, security, business, database, backup, and recovery evidence;
- the approval and change record identifiers;
- staging and production promotion evidence;
- the previous approved rollback release;
- post-deployment validation, observation, and closure results.

Evidence references must be repository-relative paths or approved opaque record
identifiers. Secrets, credentials, tokens, database URLs, customer data, and
personal contact details must never be placed in a release manifest.

## Release types

| Type       | Purpose                                          | Identity                                    |
| ---------- | ------------------------------------------------ | ------------------------------------------- |
| Foundation | Internal non-deployable evidence                 | `airmax-foundation-<version>-<sha12>-<run>` |
| Candidate  | Stabilization and approval evaluation            | `vX.Y.Z-rc.N`                               |
| Stable     | Approved production release                      | `vX.Y.Z`                                    |
| Hotfix     | Urgent backward-compatible production correction | New patch version, `vX.Y.Z`                 |

A branch name, CI success, artifact upload, changelog entry, or completed
template is not a release approval.

## Source-control model

AIRMAX uses protected-trunk governance:

1. Changes enter `main` through reviewed pull requests.
2. Required CI checks must pass on the exact source SHA.
3. A candidate is identified from an immutable commit after scope freeze.
4. Short-lived stabilization branches may be used only when parallel mobile
   store review or a critical stabilization window requires them.
5. Hotfixes originate from the currently supported production baseline and are
   merged back into `main`.
6. Production tags are immutable. Moving, deleting, or reusing a release tag is
   prohibited.

Branch protection, required reviewers, tag protection, and signed-tag
enforcement are hosting-platform controls and remain production blockers until
configured and independently verified.

## Release lifecycle

The approved lifecycle is:

`planned -> candidate -> verified -> staging -> approved -> production -> observed -> closed`

Alternative terminal states are `rejected`, `superseded`, and `rolled-back`.
Skipping a state requires a documented emergency exception approved by the
Release Manager, Engineering Owner, Security Owner, and affected operational
owner. Database controls cannot be skipped when migrations or data risk exist.

## Required evidence gates

Before production approval, the release record must prove:

- immutable version, tag, and source SHA alignment;
- required CI and artifact-verification success;
- artifact checksum and SBOM coverage;
- QA acceptance and critical customer-journey validation;
- security review and unresolved-risk disposition;
- business acceptance;
- runtime configuration readiness without embedded secrets;
- database migration, backup, restore, and compatibility readiness when
  applicable;
- rollback predecessor availability and compatibility;
- release notes, support notes, and communication readiness;
- named go/no-go and execution owners.

## Separation of duties

Artifact generation, verification, approval, deployment, and release closure
must remain distinguishable actions. Repository write access does not imply
production approval. No individual may self-approve every required gate for a
production release.

## Related controls

- [Versioning policy](release-versioning-policy.md)
- [Release RACI](release-raci.md)
- [Approval workflow](release-approval-workflow.md)
- [Promotion lifecycle](release-promotion-lifecycle.md)
- [Rollback governance](release-rollback-governance.md)
- [Communication policy](release-communication-policy.md)
- [Artifact foundation](artifact-foundation.md)
- [Database deployment runbook](database-deployment-runbook.md)

## Current foundation boundary

The current artifact workflow remains internal, unsigned or development-signed,
non-deployable, and non-production. Release validation checks policy and
metadata consistency only. It does not authorize or perform release operations.
