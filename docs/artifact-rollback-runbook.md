# AIRMAX rollback artifact runbook foundation

## Current status

The Artifact Foundation workflow does not create an approved rollback artifact.
All component outputs are marked `productionReady: false` and the consolidated
manifest is marked `deployable: false`.

This runbook defines evidence handling and the future rollback boundary. It does
not authorize deployment or automatic rollback.

Release-wide decision ownership, mobile rollback constraints, and predecessor
eligibility are defined by the
[release rollback governance policy](release-rollback-governance.md).

## Foundation evidence verification

For a downloaded `airmax-release-evidence-*` workflow artifact:

1. Record the GitHub workflow URL, run ID, run attempt and source SHA.
2. Confirm the workflow ran manually from `main`.
3. Keep the directory layout unchanged.
4. Run `node scripts/artifacts/verify-artifacts.js --root <evidence-directory>`
   from the matching source revision.
5. Confirm every checksum, manifest entry and CycloneDX SBOM passes.
6. Confirm the manifest states that external publication, production signing and
   deployment are false.
7. Treat any missing file, hash mismatch, unexpected file, source mismatch or
   malformed SBOM as an integrity failure.

Foundation verification proves internal consistency only. It does not make an
artifact safe to deploy.

## Future production rollback eligibility

A future rollback artifact must have all of the following before selection:

- approved production release identifier and full source SHA;
- successful production validation and security gates;
- immutable authoritative storage reference;
- verified checksums and signed provenance;
- complete SBOM and vulnerability decision;
- platform-appropriate production signature;
- retained runtime configuration contract;
- database schema and migration compatibility assessment;
- deployment and health verification evidence;
- unexpired rollback retention;
- release, application, database and incident-owner approval.

The database recovery documentation remains authoritative for database rollback
and restore decisions. Application rollback must not run database migration
repair, `migrate resolve`, destructive DDL or automatic restore operations.

## Rollback decision sequence

```text
incident declared
-> freeze deployments
-> identify current release and failure boundary
-> select previously verified production artifact
-> verify checksum, provenance, signature and retention
-> confirm database compatibility
-> obtain explicit owner approvals
-> execute separately approved deployment runbook
-> validate health, authentication and critical business flows
-> preserve incident and rollback evidence
```

## Stop conditions

Stop and escalate if:

- only a foundation artifact is available;
- any checksum or signature fails;
- source SHA or release metadata is ambiguous;
- the artifact has expired or was copied from unapproved storage;
- database compatibility is unknown;
- signing identity is invalid or revoked;
- security scanning is missing or failed;
- rollback requires schema or data changes outside the approved incident plan.

## Remaining blocker

Production rollback remains unavailable until authoritative storage, production
packaging, signing/provenance, security scanning, retention and deployment
foundations are approved and rehearsed.
