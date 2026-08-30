# AIRMAX release RACI

## Role assignment rule

This document defines roles, not personal identities. Each production release
record must assign accountable teams or approved operators through the change
management system. Personal contact data must not be committed to the
repository.

## Roles

- **Release Manager (RM):** owns coordination, final go/no-go, rollback decision,
  observation, and closure.
- **Engineering Owner (EO):** owns source, build, artifact, runtime compatibility,
  and technical validation.
- **Database Owner (DO):** owns migration, backup, restore, data validation, and
  application/schema compatibility decisions.
- **Security Owner (SO):** owns security evidence, exceptions, secrets/signing
  controls, and risk acceptance routing.
- **Business Owner (BO):** owns business acceptance and customer-impact approval.
- **Operations Owner (OO):** owns environment readiness, execution, health checks,
  monitoring, and operational evidence.
- **Support/Communications Owner (CO):** owns support readiness and approved
  internal/external communication.

## RACI matrix

| Activity                                | RM  | EO  | DO  | SO  | BO  | OO  | CO  |
| --------------------------------------- | --- | --- | --- | --- | --- | --- | --- |
| Scope and candidate freeze              | A   | R   | C   | C   | C   | C   | I   |
| Version, SHA, and tag verification      | A   | R   | I   | C   | I   | I   | I   |
| CI and artifact verification            | A   | R   | I   | C   | I   | C   | I   |
| QA and critical-flow validation         | A   | R   | C   | C   | C   | C   | I   |
| Database migration and backup readiness | C   | C   | A/R | C   | I   | R   | I   |
| Security review and risk disposition    | C   | C   | C   | A/R | I   | C   | I   |
| Business acceptance                     | C   | C   | I   | I   | A/R | I   | C   |
| Release communication                   | A   | C   | C   | C   | C   | C   | R   |
| Staging promotion                       | A   | C   | C   | C   | I   | R   | I   |
| Production go/no-go                     | A/R | C   | C   | C   | C   | C   | I   |
| Production execution                    | A   | C   | C   | C   | I   | R   | I   |
| Rollback decision                       | A/R | C   | C   | C   | C   | R   | I   |
| Release closure                         | A/R | C   | C   | C   | C   | R   | C   |

`A` means accountable, `R` responsible, `C` consulted, and `I` informed.

## Approval quorum

Production approval requires affirmative decisions from RM, EO, SO, BO, and DO
when database changes, database risk, or data compatibility are in scope. OO
must confirm execution readiness. A single operator cannot satisfy all approval
roles.

## Delegation and escalation

- Delegates must hold the same approved role and be recorded before execution.
- Missing, expired, or ambiguous ownership blocks the release.
- Security and database rejections cannot be overruled informally.
- Emergency decisions require a documented exception, expiry, compensating
  controls, and post-incident review.
- The Release Manager stops the release when evidence or ownership changes.
