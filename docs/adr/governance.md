# AIRMAX ADR governance

This policy governs decision records, not production execution. The
[production governance boundary](README.md#production-governance-boundary)
applies to every lifecycle state.

## Identity and preservation

- Use a platform-wide sequence with identifier `ADR-NNNN` and filename
  `NNNN-short-decision-title.md`, with lowercase hyphen-separated title words.
  Numbers have at least four digits and expand when necessary.
- The ADR Custodian allocates permanent numbers before a numbered draft is
  published and resolves concurrent allocation conflicts before merge.
- ADR numbers are permanent and cannot be reused. Gaps are permitted; never
  renumber records to remove gaps.
- Framework files are not ADRs and receive no numbers.
- Published paths remain stable. Preserve abandoned numbered records as
  withdrawn records rather than deleting them or recycling their numbers.
- Accepted ADRs cannot be silently rewritten. Material changes to scope,
  reasoning, selected options, or accepted trade-offs require a new ADR.
- Editorial corrections, ownership changes, and lifecycle updates require
  review and a review-history entry; preserve the accepted reasoning.
- Superseded ADRs remain available at their original paths. Do not move records
  into archive directories. Historical decisions must remain traceable through
  the registry, links, and version history.

## Lifecycle states

| State        | Meaning and entry requirements                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `draft`      | Initial working state with an owner assigned and context documented. Unknowns are explicitly identified.                                  |
| `proposed`   | Ready for review, with alternatives documented, risks identified, and applicable reviewers and approvers assigned.                        |
| `accepted`   | Decision approved and trade-offs accepted for the reviewed revision. Implementation may proceed only through separate approval processes. |
| `rejected`   | Decision reviewed but not selected. The rejection reason and approval evidence reference are recorded.                                    |
| `withdrawn`  | Proposal removed from consideration before acceptance. The reason is documented and the record retained.                                  |
| `deprecated` | Previously accepted decision is no longer recommended. Historical reasoning and transition implications are preserved.                    |
| `superseded` | Decision replaced by another accepted ADR. A replacement reference and the scope of replacement are required.                             |

## Transitions and authority

| Transition                       | Required action                                                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draft → Proposed                 | Decision Owner confirms review readiness and approval routing.                                                                                       |
| Proposed → Draft                 | Decision Owner records needed revisions; approvals for materially changed content must be renewed.                                                   |
| Proposed → Accepted              | Accountable Authority confirms every applicable approval is affirmative and current; Decision Owner records the state through review.                |
| Proposed → Rejected              | Required Approver records rejection and rationale; Decision Owner records disposition.                                                               |
| Draft/Proposed → Withdrawn       | Decision Owner records withdrawal reason; custodian preserves the number and registry entry.                                                         |
| Accepted → Deprecated            | Accountable Authority and affected Approvers approve retirement conditions and impact on existing implementations.                                   |
| Accepted/Deprecated → Superseded | Replacement ADR is accepted by its applicable Approvers, and affected authorities confirm replacement scope. Both records are linked through review. |

Rejected, withdrawn, and superseded records remain historical. A renewed
proposal receives a new number and references the earlier record. A draft
replacement does not supersede an accepted decision. Record `Supersedes` on the
replacement and `Superseded By` on the predecessor; prohibit self-links and
cyclic replacement chains.

Acceptance and implementation completion are separate. Track delivery and
verification through implementation references, not additional ADR states.

## Approval and evidence requirements

Use the [ownership model](ownership-model.md) to identify the accountable
authority and applicable domain approvers before formal review. Missing or
ambiguous authority blocks acceptance. Required rejections cannot be overridden
by majority vote or informal agreement.

Record role decisions, timestamps, and sanitized approval/change evidence
references in the approved change-management system. Bind approval to the exact
reviewed commit or immutable content revision, referenced in `Reviewed Revision`.
The subsequent status-recording commit can reference that revision; no
self-referencing commit hash is required. Material changes after review require
renewed approval against the changed revision.

Repository write access, a passing check, a merged proposal, or a completed
template alone does not prove decision approval. Accepted records must contain
no unresolved approval-critical placeholders. Use `not-applicable` with rationale
where appropriate. Custodian checks cover required fields, state, unique number,
owner, links, approval references, and information handling; they do not replace
domain review or independently prove external evidence.

Security exceptions remain separately authorized and must have an approved
reference, scope, expiry, and compensating controls. An ADR cannot grant an
exception or bypass release, migration, infrastructure, or deployment gates.

## Review requirements

The Decision Owner sets the next review date with the Accountable Authority.
Review earlier when security changes, cost changes, major incidents, invalid
assumptions, or technology changes affect the decision. Dependency changes and
new operational evidence also trigger applicability review.

Record the trigger, findings, affected approvals, and next action in review
history. An overdue review flags applicability for reassessment; it does not
erase historical acceptance. Material change requires a new ADR. Affected
implementation or release work must obtain current approvals through its own
governance process.

## Registry and validation boundary

Maintain the [registry](index.md) in the same reviewed change as record creation
or lifecycle changes. ADR metadata is authoritative; the registry summarizes it.
Check local links and reciprocal replacement references during review.

This documentation foundation installs no validators, dependencies, automated
secret scanning, required-reviewer controls, or CI/CD changes. Future automated
checks require a separately approved implementation scope. Human review must
also follow the [information handling rules](README.md#information-handling).
