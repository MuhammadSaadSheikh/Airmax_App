# AIRMAX sanitized release approval record

Copy this template into the approved change-management system. Do not commit a
completed record containing personal details, credentials, tokens, customer
data, database URLs, private infrastructure addresses, or secret evidence.

## Identity

- Release ID:
- Proposed version:
- Proposed tag:
- Full source SHA:
- Artifact-set ID/digest:
- CI run reference:
- Change record ID:
- Approval record ID:
- Candidate expiry:

## Scope and compatibility

- Included components:
- Customer-visible changes:
- API compatibility decision:
- Database/migration impact:
- Supported mobile/backend compatibility:
- Known issues and accepted limitations:

## Evidence references

- CI validation:
- Artifact verification and checksums:
- SBOM/security review:
- QA evidence:
- Business/UAT evidence:
- Database deployment evidence:
- Backup/recovery evidence:
- Release notes/communication plan:
- Rollback predecessor and compatibility evidence:

## Readiness checklist

- [ ] Version, proposed tag, source SHA, and artifact-set identity agree.
- [ ] Source and artifacts are immutable and verification is current.
- [ ] No credentials or environment secrets are embedded.
- [ ] QA and critical customer journeys passed.
- [ ] Security findings have an approved disposition.
- [ ] Database, backup, restore, and compatibility gates are complete when
      applicable.
- [ ] Rollback predecessor is retained, verified, and compatible.
- [ ] Monitoring, incident ownership, maintenance window, and communications
      are ready.
- [ ] Production signing/store requirements are complete when mobile is in
      scope.

## Role decisions

Record role/team identifiers, decisions, timestamps, and sanitized evidence
references in the authoritative change system.

| Role                                   | Decision (`approved`/`rejected`) | Timestamp | Evidence reference |
| -------------------------------------- | -------------------------------- | --------- | ------------------ |
| Release Manager                        |                                  |           |                    |
| Engineering Owner                      |                                  |           |                    |
| Database Owner or `not-applicable`     |                                  |           |                    |
| Security Owner                         |                                  |           |                    |
| Business Owner                         |                                  |           |                    |
| Operations Owner readiness             |                                  |           |                    |
| Support/Communications Owner readiness |                                  |           |                    |

## Final go/no-go

- Decision:
- Decision timestamp:
- Approved target environment:
- Approved maintenance window:
- Observation duration:
- Rollback thresholds:
- Conditions requiring reapproval:

Completion of this template does not create a Git tag, GitHub release,
publication, deployment, or store submission.
