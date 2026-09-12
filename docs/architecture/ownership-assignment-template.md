# Architecture ownership assignment template

Follow the [collection and evidence rules](README.md#collection-and-evidence-rules).
All assignment cells are intentionally blank. Populate only authorized role/team
identifiers and reference the external record proving actual operator assignments.

- Assignment record reference:
- Scope:
- Appointment/authority evidence:
- Delegation evidence:
- ADR Custodian:
- Last reviewed:
- Next review:

| Domain            | Decision Owner | Reviewer | Approver | Implementation Owner | Accountable Authority |
| ----------------- | -------------- | -------- | -------- | -------------------- | --------------------- |
| Environment       |                |          |          |                      |                       |
| Cloud             |                |          |          |                      |                       |
| Compute           |                |          |          |                      |                       |
| Database          |                |          |          |                      |                       |
| Redis             |                |          |          |                      |                       |
| Network/Security  |                |          |          |                      |                       |
| Scaling           |                |          |          |                      |                       |
| Disaster Recovery |                |          |          |                      |                       |
| Observability     |                |          |          |                      |                       |
| Cost              |                |          |          |                      |                       |

## Separation and authority

Decision Owner != Approver != Implementation Owner

The Decision Owner must differ from the Approver, and the Approver must differ
from the Implementation Owner. A Decision Owner may also own implementation
under the existing [ownership model](../adr/ownership-model.md). Different role
labels for one operator do not prove separation.

Each record needs a decision owner, applicable reviewers and independent
approvers, implementation responsibility, and an accountable authority. Include
all required domain approvers; the Approver column is not limited to one role.
Verify appointments and separation in the authorized system without committing
personal information.

Production-impacting decisions require Engineering and Security approval and
Operations acceptance. Add Infrastructure and Database approval when affected,
Business for business/customer/recovery impact, Finance for spending or cost
impact, and authorized privacy/legal review where applicable. Release governance
changes also require Release Manager approval.

A domain owner who authors or implements the proposal needs a different
authorized operator to approve it. This also applies to Finance-authored cost
proposals. Missing authority blocks readiness; this template grants no authority.
