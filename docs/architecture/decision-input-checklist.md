# Architecture decision input checklist

Use this master checklist with the [collection rules](README.md#collection-and-evidence-rules).
All items start unchecked. Completion requires current evidence and responsible
review; a checkbox alone does not grant approval.

- Collection record reference:
- Scope and affected ADR domains:
- Coordinating role:
- Evidence references:
- Review date and next review:
- Missing inputs, responsible roles, and due dates:

## Business inputs

- [ ] Customer scale and growth timeline documented.
- [ ] Active user scale and concurrency assumptions documented.
- [ ] Geographic coverage documented.
- [ ] Availability expectations and critical journeys documented.
- [ ] Recovery expectations and domain priorities documented.
- [ ] Compliance and residency requirements reviewed.
- [ ] Budget constraints supplied by authorized owners.

## Technical inputs

- [ ] API workload and authentication demand documented.
- [ ] Database workload and connection requirements documented.
- [ ] Redis workload and state-loss requirements documented.
- [ ] WebSocket requirements documented.
- [ ] External integrations and side effects inventoried.
- [ ] Storage requirements, growth, and retention documented.
- [ ] Admin sessions, server rendering, and refresh behavior assessed.
- [ ] Background jobs and measurement limitations documented.

## Operational inputs

- [ ] Ownership and delegates assigned.
- [ ] On-call coverage defined.
- [ ] Incident process and escalation defined.
- [ ] Maintenance windows and blackout periods defined.
- [ ] Deployment process and frequency defined.

## Security inputs

- [ ] Access model reviewed.
- [ ] Threat model available.
- [ ] Secrets ownership assigned.
- [ ] Network boundaries reviewed.
- [ ] Data classification and handling rules reviewed.

## Financial inputs

- [ ] Budget owner and authority confirmed.
- [ ] Procurement requirements documented.
- [ ] Cost monitoring and escalation assigned.
- [ ] Vendor approval process defined.

## Approval readiness

- [ ] Decision owner assigned.
- [ ] Reviewers assigned.
- [ ] Independent approvers and their authority confirmed.
- [ ] Implementation owner assigned.
- [ ] Accountable authority and custodian identified.
- [ ] Separation of duties verified in the authorized system.
- [ ] Decision-specific [ADR readiness](adr-readiness-checklist.md) reviewed.

## Unresolved inputs

| Input | Affected Domain | Evidence Needed | Responsible Role | Due Date | Blocking Effect |
| ----- | --------------- | --------------- | ---------------- | -------- | --------------- |
