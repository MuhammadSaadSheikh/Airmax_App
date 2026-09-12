# AIRMAX Architecture Decision Records

Architecture Decision Records (ADRs) preserve the context, alternatives,
reasoning, and consequences of significant technical decisions. AIRMAX uses
them to explain why an approach was accepted, which assumptions it depends on,
and when it should be reconsidered. Git history and permanent references keep
that reasoning available as implementation and ownership change.

This directory contains the governance framework only. No architecture
decision is recorded or approved by these framework documents.

## Framework documents

- [Governance and lifecycle](governance.md)
- [Reusable template](template.md)
- [ADR registry](index.md)
- [Ownership model](ownership-model.md)

## Decisions requiring an ADR

Use an ADR for significant or enduring choices affecting system boundaries,
production infrastructure, persistence and migration strategy, security and
privacy, integration contracts, reliability and recovery, artifact handling,
or release architecture. Material cost commitments, difficult-to-reverse
choices, and changes to an accepted decision also require recorded reasoning.

Routine implementation within an accepted strategy can reference the existing
ADR. These categories do not select a technology, provider, or production design.

## Production governance boundary

ADRs document decisions but do not authorize:

- Production deployment
- Database migration execution
- Infrastructure changes
- Security exceptions
- Release approval

Acceptance records agreement with architectural reasoning. Implementation must
pass its own applicable approval and execution processes.

## Governance integration

- **Release management:** releases may reference ADR IDs and their reviewed
  revisions. ADR acceptance does not equal release approval; deployment approval
  remains separate. Follow [release management](../release-management.md), the
  [release RACI](../release-raci.md), and the
  [approval workflow](../release-approval-workflow.md). Architectural changes to
  approved release scope require reassessment under that workflow.
- **Database governance:** ADRs document database strategy and compatibility
  assumptions. They do not execute migrations. Migration approval remains
  separate under the [deployment runbook](../database-deployment-runbook.md).
  [Backup](../database-backup-policy.md) and
  [recovery](../database-recovery-procedure.md) controls remain applicable;
  application rollback does not authorize database recovery.
- **Security governance:** ADRs document security trade-offs. Security review,
  risk acceptance, and exception authorization remain separate under the
  [release approval workflow](../release-approval-workflow.md). Consider existing
  [security controls and limitations](../../server/src/config/SECURITY.md).
- **Artifact governance:** ADRs may reference sanitized artifact identities and
  evidence. Artifact approval remains separate under the
  [artifact foundation](../artifact-foundation.md),
  [retention policy](../artifact-retention-policy.md), and
  [rollback governance](../release-rollback-governance.md). ADR acceptance does
  not make foundation artifacts deployable.

This framework does not change release schemas, validation tools, CI/CD, or
hosting-platform controls.

## Creating a future ADR

1. Identify the decision, scope, and affected domains.
2. Assign a decision owner, accountable authority, reviewers, approvers, and
   implementation owner using the [ownership model](ownership-model.md).
3. Obtain a permanent number from the custodian and copy the
   [template](template.md) into the naming format defined in governance.
4. Document context, assumptions, constraints, and the problem.
5. Analyze alternatives and review trade-offs, risks, and verification criteria.
6. Propose the record through a reviewed pull request and collect applicable
   approvals against the exact reviewed revision.
7. Accept the decision only when the [governance requirements](governance.md)
   are met; update the registry through review.
8. Link separately approved implementation work and subsequent verification
   evidence without treating acceptance as execution authorization.

## Information handling

Use role/team identifiers and sanitized repository-relative references or
approved opaque evidence IDs. Keep authoritative approval records and restricted
evidence in the approved change-management system. Do not include passwords,
API keys, tokens, database connection URLs, credentials, production access
information, or personal information in ADRs or their registry.
