# ADR template — not a decision record

Copy this template only when a future decision is authorized for preparation.
Obtain its number from the ADR Custodian. Replace placeholders with sanitized
content; use role/team identifiers, repository-relative references, or approved
opaque evidence IDs. Follow [governance](governance.md) and
[information handling](README.md#information-handling).

Draft unknowns must be explicit. Accepted records cannot retain
approval-critical unknowns. Use `not-applicable` with rationale where justified.
No approval, decision, or implementation authorization is supplied by this file.

## Metadata

- ADR Number: <custodian-assigned identifier>
- Title: <decision title>
- Status: <allowed lifecycle state>
- Domain: <affected domains>
- Decision Owner: <role/team identifier>
- Accountable Authority: <role/team identifier>
- Reviewers: <role/team identifiers>
- Approvers: <required role/team identifiers and sanitized approval references>
- Implementation Owner: <role/team identifier>
- Created Date: <YYYY-MM-DD>
- Proposed Date: <YYYY-MM-DD or not-yet-proposed>
- Accepted Date: <YYYY-MM-DD or not-yet-accepted>
- Last Reviewed: <YYYY-MM-DD or not-yet-reviewed>
- Next Review: <YYYY-MM-DD and event triggers>
- Related ADRs: <references and required dependencies, or none>
- Supersedes: <reference or none>
- Superseded By: <reference or none>
- Reviewed Revision: <immutable revision bound to approval, or not-yet-reviewed>

## Context

Describe scope, affected systems, assumptions, uncertainties, and dependencies.

## Problem Statement

Describe the problem and why a durable decision is needed.

## Goals

State intended outcomes and measurable success conditions.

## Non-Goals

State excluded outcomes and boundaries.

## Constraints

Identify established technical, business, operational, and policy constraints.

## Decision Drivers

Explain evaluation criteria and their relative importance.

## Options Considered

Compare feasible alternatives, supporting evidence, costs, risks, and trade-offs.
Include retaining the current approach where applicable and explain why options
are not selected.

## Decision

Describe the proposed or accepted choice, rationale, and applicability boundaries.
Keep proposal wording distinct from an approved decision.

## Consequences

Describe benefits, drawbacks, obligations, and downstream effects.

## Risks

Identify risk owners, likelihood, impact, mitigations, and unresolved questions.

## Security Impact

Assess trust boundaries, access control, secret handling, encryption, auditability,
and required independent security review without including restricted details.

## Privacy Impact

Assess data classification, minimization, residency, retention, and privacy review.

## Cost Impact

Describe estimates, assumptions, ongoing and transition costs, and Finance review.

## Operational Impact

Describe support, observability, capacity, maintenance, and ownership implications.

## Reliability & Recovery Impact

Assess failure modes, availability, recovery objectives, and rehearsal requirements.
Reference separately approved objectives rather than inventing approved targets.

## Compatibility & Migration Impact

Describe API, client, schema, and data compatibility and transition requirements.
Migration execution approval remains separate.

## Rollback / Change Conditions

State reconsideration triggers, reversibility constraints, and recovery references.
Do not treat this section as authorization to execute rollback or recovery.

## Verification Criteria

Define evidence needed to demonstrate that implementation satisfies the decision.

## Implementation References

Link separately approved work, release identities, artifacts, and verification
evidence using sanitized references. Mark work not yet performed explicitly.

## Exceptions / Dissent

Record objections and their disposition. Reference separately authorized exceptions,
including scope, expiry, and compensating controls, or state that none apply.

## Review History

| Date | Reviewed Revision | Role/Team | Trigger or Change | Outcome / Evidence Reference | Next Review |
| ---- | ----------------- | --------- | ----------------- | ---------------------------- | ----------- |
