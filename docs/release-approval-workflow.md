# AIRMAX release approval workflow

## Safety boundary

Completing an approval template does not create a tag, publish an artifact,
deploy an environment, or grant repository/platform permissions. Approval must
be recorded in the authorized change system and referenced by sanitized ID.

## Approval states

- `not-requested`: foundation evidence only;
- `pending`: review started but one or more required decisions are absent;
- `approved`: every applicable gate is affirmative and current;
- `rejected`: a required owner rejected the release;
- `expired`: evidence, timing, scope, or environment changed after approval.

Any source SHA, artifact digest, scope, migration, configuration, signing,
security finding, or rollback-plan change returns the release to `pending`.

## Required sequence

1. **Candidate record:** lock scope, proposed version, source SHA, and candidate
   identity.
2. **Technical evidence:** verify CI, artifacts, checksums, SBOMs, configuration,
   and compatibility.
3. **QA/UAT:** validate critical customer journeys and record known issues.
4. **Database readiness:** link migration, backup, recovery, and rollback
   evidence when applicable.
5. **Security review:** record risk disposition without embedding findings that
   contain secrets.
6. **Operational readiness:** confirm environment, monitoring, maintenance,
   incident, and communication readiness.
7. **Role decisions:** collect required RACI decisions with timestamps and
   evidence references.
8. **Go/no-go:** Release Manager records the final decision for the exact SHA and
   artifact set.
9. **Promotion:** execution requires a separate environment gate.
10. **Closure:** record health results, observation outcome, deployed identity,
    communications, and rollback or closure state.

## Fail-closed conditions

Stop release processing when:

- version, tag, SHA, artifact, or checksum identity differs;
- required evidence is missing, stale, or inaccessible;
- a required decision is absent, rejected, expired, or assigned ambiguously;
- production configuration or credentials would be embedded in an artifact;
- database backup, migration, or compatibility evidence is incomplete;
- no verified rollback predecessor exists;
- customer-impact communication is required but not approved;
- an environment differs from the approved target.

## Template

Use [release/templates/release-approval.md](../release/templates/release-approval.md)
as the sanitized checklist. Store the completed authoritative record in the
approved change-management system; commit only an approved sanitized reference
when policy requires it.
