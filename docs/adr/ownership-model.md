# AIRMAX ADR ownership model

Roles describe responsibilities, not personal identities or newly granted
permissions. Assign approved role/team identifiers for each future ADR and keep
authoritative operator assignments in the approved change-management system.

## Decision Owner

Responsible for creating the ADR, maintaining its relevance, and updating its
lifecycle state through reviewed changes after the required approvals. The owner
documents context, coordinates review, and records review triggers and outcomes.

## Reviewer

Responsible for reviewing alternatives, challenging assumptions, and identifying
risks. Reviewers assess evidence and consequences within their domain; review
participation alone does not grant approval authority.

## Approver

Responsible for accepting trade-offs and approving or rejecting the decision
within an assigned domain. Decisions must identify the reviewed revision and
sanitized authoritative evidence reference. Required objections must be resolved
through the applicable governance process before acceptance.

## Accountable Authority

Responsible for confirming decision scope, required approval routing, and that
all required decisions are current before acceptance. This authority cannot
substitute for missing domain approvals or waive production controls.

## Implementation Owner

Responsible for executing separately approved implementation and providing
verification evidence. ADR acceptance does not authorize execution. The owner
links delivery and verification records back to the governing decision.

## ADR Custodian

Responsible for ADR numbering, registry maintenance, and governance compliance.
The custodian preserves permanent identities and historical links, coordinates
allocation conflicts, and checks record completeness. Custodianship does not
confer architecture approval authority.

## Separation of duties

Decision Owner is different from Approver.

Approver is different from Implementation Owner.

For a given ADR, assign different accountable operators to those responsibilities;
different role labels for the same operator do not satisfy separation. A Decision
Owner may also own implementation, but cannot approve that decision. Verify
operator separation in the external approval system without committing personal
information. Repository access does not grant approval authority.

## Domain routing

Use existing [release RACI](../release-raci.md) roles where applicable. The
following defines routing responsibilities, not actual team appointments:

| Domain            | Decision ownership                                  | Required review and approval routing                                                      |
| ----------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Infrastructure    | Designated Infrastructure Owner                     | Engineering, Operations, Security, and Finance for cost impact                            |
| Database          | Database Owner                                      | Engineering, Security, Operations, and affected infrastructure/business authorities       |
| Security          | Security Owner                                      | Independent authorized security approval and affected engineering/operational authorities |
| Backend/API       | Engineering or designated backend owner             | Engineering approval and affected Security, Operations, and Database authorities          |
| Release/artifacts | Engineering or designated artifact owner            | Release Manager, Security, Operations, and affected storage authority                     |
| Recovery          | Database or Infrastructure Owner according to scope | Operations, Security, Engineering, Business, and Finance where affected                   |

For production-impacting ADRs, require Engineering and Security approval and
Operations acceptance. Add Infrastructure and Database approval when those
domains are affected. Require Business approval for customer, availability,
recovery-objective, or business-risk impact, and Finance approval for spending
commitments or cost impact. Route privacy and retention implications to the
applicable authorized privacy/legal authority. Changes to release governance
also require Release Manager approval.

Infrastructure, Finance, and other authorities must be explicitly assigned
through existing organizational governance; this document does not appoint them.
Where a domain owner authors or implements the proposal, use a different
authorized operator as approver. Record justified non-applicability for
conditional domains. Missing authority or separation blocks acceptance.

The production release quorum, deployment approvals, database controls, and
security exception processes remain separate and unchanged. See
[governance integration](README.md#governance-integration).
