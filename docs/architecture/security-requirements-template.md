# Security requirements input template

Follow the [collection and evidence rules](README.md#collection-and-evidence-rules).
Record requirements and sanitized references only. Keep restricted threat details,
access inventories, and authoritative approvals in the approved system.

- Record reference and scope:
- Security responsible role:
- Source/evidence references:
- Collected date:
- Last reviewed and next review:
- Security review evidence:
- Applicable privacy/legal authority and evidence:

## Identity and access

- Identity requirements (user and administrator lifecycle):
- Access control (roles, entitlements, environment separation):
- Privileged access (approval, audit, expiry):
- Developer access:
- Emergency access and revocation authority:

## Secrets

- Secrets management (custodians, delivery, access boundaries):
- Rotation requirements:
- Revocation and compromise response:
- Key ownership and recovery requirements:

## Network and threats

- Network security (ingress, egress, internal communication):
- External exposure and integration boundaries:
- Threat model and review reference:
- Trust boundaries and unresolved control conflicts:

## Data and assurance

- Data classification:
- Residency and handling requirements:
- Audit requirements (coverage, access, review responsibility):
- Retention requirements (duration, deletion, legal hold authority):
- Logging and telemetry redaction requirements:
- Security acceptance criteria:
- Separately authorized exception references, if applicable:
- Missing approvals, responsible roles, and due dates:

Security review of inputs does not authorize a security exception or approve a
future architecture. Follow the [ADR ownership model](../adr/ownership-model.md)
and existing [backup data-handling requirements](../database-backup-policy.md).
