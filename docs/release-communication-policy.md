# AIRMAX release communication policy

## Required audiences

- Engineering receives scope, source range, validation, compatibility, known
  issues, and ownership details.
- Operations receives deployment order, configuration references, maintenance
  window, health checks, rollback thresholds, and escalation details.
- Support receives customer-visible behavior, limitations, troubleshooting,
  and escalation guidance.
- Business stakeholders receive scope, acceptance, risk, impact, timing, and
  success criteria.
- Customers receive approved maintenance, impact, material change, incident,
  and recovery communication when applicable.

## Communication gates

The release record must identify the communication owner, required audiences,
planned timing, approval state, and sanitized evidence reference. Customer
communication must be approved by the Business Owner and
Support/Communications Owner. Security or privacy content requires Security
Owner review.

## Content rules

Release communications may include:

- release identity and timing;
- customer-visible scope and impact;
- planned maintenance and expected availability;
- known limitations and safe workarounds;
- support and escalation channels through approved operational systems;
- rollback or recovery status.

They must not include secrets, credentials, private infrastructure details,
security exploit instructions, personal contact data, or customer records.

## Changelog and release notes

- `CHANGELOG.md` provides durable version-oriented change history.
- `release/templates/release-notes.md` is the per-release communication source.
- Migration and breaking changes must link to authoritative technical runbooks.
- A release note is evidence only and cannot substitute for approvals.

## Emergency communication

Emergency releases still require an identified communications owner. If normal
lead time is unavailable, record the exception, audience, approval, and
follow-up communication deadline in the change record.
