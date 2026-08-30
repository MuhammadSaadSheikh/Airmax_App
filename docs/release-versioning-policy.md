# AIRMAX versioning and tag identity policy

## Canonical version

AIRMAX uses Semantic Versioning in `MAJOR.MINOR.PATCH` form:

- `MAJOR`: incompatible customer, API, operational, or data-contract change;
- `MINOR`: backward-compatible capability;
- `PATCH`: backward-compatible correction or security fix.

Prerelease candidates use `MAJOR.MINOR.PATCH-rc.N`. Build metadata may appear in
internal artifact names but is not part of the production Git tag.

The repository root version is the future canonical platform version. Backend
and admin package versions must match it for a coordinated AIRMAX release. This
policy does not change any current version.

## Release identity

| Field                 | Rule                                        |
| --------------------- | ------------------------------------------- |
| Stable Git tag        | `vMAJOR.MINOR.PATCH`                        |
| Candidate Git tag     | `vMAJOR.MINOR.PATCH-rc.N`                   |
| Stable release ID     | `airmax-vMAJOR.MINOR.PATCH`                 |
| Foundation release ID | `airmax-foundation-<version>-<sha12>-<run>` |
| Source identity       | Full lowercase 40-character Git SHA         |

The tag version, manifest version, package version, mobile marketing version,
and release-note version must describe the same release. The tag must resolve to
the manifest source SHA.

## Component versions

- Backend and admin use the canonical `MAJOR.MINOR.PATCH` version.
- Android `versionName` must represent the canonical release version.
- Android `versionCode` must be a positive, monotonically increasing integer.
- iOS `MARKETING_VERSION` must represent the canonical release version.
- iOS `CURRENT_PROJECT_VERSION` must be a positive, monotonically increasing
  build number.
- Environment names do not modify the canonical version. Environment and
  promotion state belong in deployment metadata.

Independent component releases require a separately approved compatibility and
support policy. Until then, AIRMAX components are governed as a coordinated
platform release.

## Tag controls

Production tags must be:

- created only after the approval record reaches `approved`;
- annotated and cryptographically signed after signing governance is approved;
- protected against deletion, overwrite, and reuse;
- created on the exact verified source SHA;
- traceable to the release manifest and release notes.

Candidate tags never authorize production deployment. A rejected or superseded
candidate tag remains immutable evidence and must not be repointed.

No tool introduced by Phase 5A.3.3 creates tags or GitHub releases.

## Hotfixes

A hotfix receives a new patch version and goes through the same identity,
artifact, security, database-compatibility, approval, and rollback gates. An
emergency may shorten elapsed time but may not reuse a version or bypass
evidence ownership.

## Validation

Release validation must reject:

- malformed or mismatched version/tag/release IDs;
- abbreviated or malformed source SHAs;
- a foundation manifest claiming approval, promotion, production signing,
  external publication, or deployability;
- an approved record missing required role decisions;
- non-monotonic mobile build numbers when historical release data becomes
  available.
