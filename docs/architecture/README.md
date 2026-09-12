# AIRMAX architecture decision inputs

This directory contains preparation inputs required before creating foundational
Architecture Decision Records. These documents collect requirements.

They do not:

- Approve architecture
- Select technologies
- Authorize deployment
- Replace ADR approval

Blank templates and unchecked checklists are not completed evidence. This phase
creates no numbered ADRs and grants no implementation or production authority.

## Preparation documents

- [Master input checklist](decision-input-checklist.md)
- [Business requirements](business-requirements-template.md)
- [Technical workload](technical-workload-template.md)
- [Operational readiness](operational-readiness-template.md)
- [Security requirements](security-requirements-template.md)
- [Financial requirements](financial-requirements-template.md)
- [Ownership assignments](ownership-assignment-template.md)
- [ADR draft readiness](adr-readiness-checklist.md)
- [Input registry](architecture-input-index.md)

## Governance relationships

The [ADR framework](../adr/README.md) governs future decision records, lifecycle,
numbering, and approval. These inputs inform those records; completing them does
not authorize creating an ADR without the required readiness review and approval.

[Release governance](../release-management.md) and the
[release approval workflow](../release-approval-workflow.md) remain separate.
Architecture input review does not approve a release or deployment.

[Database deployment governance](../database-deployment-runbook.md),
[backup policy](../database-backup-policy.md), and
[RPO/RTO approval](../database-rpo-rto-approval-template.md) remain authoritative
for their respective controls. These templates do not approve or execute migrations,
backups, or recovery.

Security input review follows the authorized Security Owner routing in the
[ADR ownership model](../adr/ownership-model.md) and
[release RACI](../release-raci.md). Review existing
[application security constraints](../../server/src/config/SECURITY.md).
No template grants a security exception.

## Collection and evidence rules

Keep completed authoritative records in the approved change/risk system. Use
role/team identifiers and sanitized repository-relative references or approved
opaque evidence IDs. Never include credentials, passwords, tokens, connection
strings, production access details, personal contact information, or customer data.

For each input, record its source, collection date, scope, responsible role,
review/approval evidence, and next review. Distinguish measured facts, forecasts,
assumptions, and unknowns. Record units, time periods, uncertainty, and dependencies.
Do not invent values or infer approval from an empty field. Justify any
not-applicable item with reviewer evidence.

## Preparation sequence

1. Assign owners, accountable authorities, and independent approvers.
2. Collect business, security, operational, financial, and workload inputs.
3. Establish environment boundaries, recovery objectives, and evaluation criteria
   before provider evaluation.
4. Map dependencies across cloud, compute, database, Redis, network/security,
   scaling, recovery, observability, and cost.
5. Review the master checklist and decision-specific draft readiness.
6. Obtain separate authorization before preparing numbered ADRs.

Security, recovery, and budget requirements inform provider evaluation early.
Detailed service designs inform later scaling, observability, recovery, and cost
evaluation. Record unresolved dependencies instead of silently assuming answers.
