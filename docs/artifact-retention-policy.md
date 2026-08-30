# AIRMAX artifact retention policy foundation

## Current foundation retention

The Artifact Foundation workflow uses GitHub Actions artifacts as temporary,
internal evidence only.

| Control                          | Foundation value |
| -------------------------------- | ---------------- |
| Retention                        | 14 days          |
| Overwrite                        | Disabled         |
| Missing output                   | Upload fails     |
| Hidden files                     | Excluded         |
| External publication             | Disabled         |
| Authoritative production storage | Not configured   |

The 14-day period supports workflow investigation and verification. It is not
an approved production retention period and does not satisfy rollback,
financial, regulatory, disaster-recovery or legal-hold requirements.

## Access boundary

- Access follows the repository's GitHub Actions permissions.
- Workflow permissions are limited to `contents: read`.
- Checkout credentials are not persisted.
- The workflow does not read repository or environment secrets.
- Artifact URLs must not be copied into public tickets or documentation.
- Downloaded evidence must retain the original manifest and `SHA256SUMS`.

Repository administrators must verify GitHub organization access, audit logging,
artifact deletion rights and Actions retention settings outside source control.

## Immutability and identity

Every upload name includes the source SHA, run ID and run attempt. `overwrite`
is false, so a repeated name fails instead of replacing prior evidence.

GitHub Actions retention is still deletable and time-limited. It is not treated
as immutable authoritative storage. A later production phase must select storage
with approved access control, encryption, retention, deletion protection and
audit evidence.

## Expiry and cleanup

Foundation artifacts expire automatically after 14 days. No cleanup job or
external deletion process is created in this phase. Before expiry, an operator
may retain the workflow logs and verification result in the approved change
record, but must not move binaries to an unapproved personal or public location.

## Production policy approval template

Before production publication, record:

- storage provider and region;
- artifact classes covered;
- access and deletion owners;
- encryption and key owner;
- standard retention duration;
- rollback retention duration;
- legal-hold requirements;
- immutability/overwrite behavior;
- backup or cross-region requirements;
- vulnerability and malware scanning gates;
- audit-log retention;
- exception approval and expiry;
- tested deletion procedure.

Until this record is approved, foundation outputs remain non-production and
must not be promoted.
