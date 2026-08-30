# AIRMAX release rollback governance

## Purpose

Rollback is an approved release decision, not an automatic response to a failed
check. This policy coordinates application, database, mobile, communication,
and incident decisions without authorizing rollback execution.

## Eligibility

A rollback predecessor is eligible only when it has:

- an immutable release ID, tag, source SHA, and verified artifact digest;
- authoritative, unexpired retention;
- checksum, SBOM, signature/provenance, and security evidence required by policy;
- proven compatibility with the current database and configuration;
- an operational health baseline;
- Release Manager, Engineering, Operations, Security, and affected Database
  Owner approval.

## Decision process

1. Detect and classify the release failure.
2. Stop further promotion and preserve evidence.
3. Identify the current release, affected environment, and failure boundary.
4. Assess customer, security, financial, and data impact.
5. Determine database state before choosing application rollback.
6. Compare rollback, roll-forward, traffic isolation, and service-degradation
   options.
7. Verify the predecessor artifact and compatibility evidence.
8. Obtain explicit role decisions and activate communications.
9. Execute only through separately approved operational procedures.
10. Validate service, observe, communicate outcome, and preserve the incident
    record.

## Database boundary

Application rollback is not database rollback. Never run reverse migrations,
automatic `prisma migrate resolve`, or automatic restore from this policy.
Database recovery follows the database recovery procedure and may require
snapshot/PITR restore or an approved forward repair.

## Mobile boundary

Already installed mobile clients cannot be assumed to roll back immediately.
The response may require stopping rollout, retaining the previous store build,
maintaining backend compatibility, or shipping a forward fix. Minimum-version
or forced-update changes require separate business, support, and security
approval.

## Stop conditions

Do not roll back when:

- artifact identity or integrity is ambiguous;
- the predecessor is expired, missing, or not authoritative;
- database compatibility is unknown;
- rollback increases data loss or security impact;
- required owners or communications are unavailable;
- the action exceeds the approved incident boundary.

## Evidence and closure

Record the decision, approvers, timestamps, release identities, artifact
digests, database state, customer impact, validation outcome, and follow-up
actions. Never place credentials, tokens, personal contact data, or customer
records in release evidence.

The existing [artifact rollback runbook](artifact-rollback-runbook.md) and
[database recovery procedure](database-recovery-procedure.md) remain the
technical evidence references.
