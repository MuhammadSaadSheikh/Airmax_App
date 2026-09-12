# Technical workload input template

Follow the [collection and evidence rules](README.md#collection-and-evidence-rules).
For each value identify whether it is measured, forecast, assumed, or unknown.
Include units, observation period, source revision, data representativeness,
uncertainty, and evidence reference. Implementation limits are not business targets.

- Record reference and scope:
- Responsible role:
- Source/evidence references:
- Collection date:
- Last reviewed and next review:
- Reviewer and review evidence:

## Backend

- API traffic assumptions and endpoint mix:
- Peak requests (rate and burst duration):
- Concurrent users:
- Latency expectations (percentiles and measurement boundary):
- Error targets:
- CPU and memory observations:
- Background jobs (schedule, throughput, deadlines, retries, durability):

## Authentication

- Login volume:
- OTP volume:
- Refresh token usage and concurrent rotation:
- Rate limit requirements (identity, aggregation, proxy behavior):
- Required outage and abuse behavior:

## Admin

- Concurrent administrators:
- Session lifetime and continuity requirements:
- Refresh behavior and coordination:
- SSR and API-route workload:
- Restart and multi-instance requirements:

## Database

- Current size and measurement date:
- Growth:
- Transactions (read/write mix and peaks):
- Queries (patterns, latency, locks):
- Connections (runtime, workers, migration, maintenance):
- Storage (capacity, throughput, retention):
- Existing-data reconciliation requirements:

## Redis

- Cache requirements:
- OTP storage (volume, TTL, correctness):
- Session requirements:
- Queue requirements:
- Memory expectations:
- Rate limiting requirements:
- Eviction, persistence, failure, and acceptable data-loss requirements:

## WebSocket

- Connections:
- Messages (rate and size):
- Fan-out:
- Reconnect behavior:
- Authentication and room authorization:
- Cross-instance delivery requirements:

## External integrations

- Integration inventory and environment boundaries:
- Volume:
- Rate limits:
- Retry requirements:
- Timeouts, duplicate delivery, and reconciliation:
- Outbound side-effect isolation for testing:

## Storage

- Attachment/object volume and size:
- Growth and access patterns:
- Retention and classification:
- Recovery and export requirements:

## Measurement and evaluation plan

- Representative dataset and permitted test environment:
- Load, burst, sustained-load, and concurrency scenarios:
- Database and Redis benchmark method:
- Failure, restart, reconnect, and recovery scenarios:
- Acceptance criteria and approving role:
- Evidence source and collection method:
- Known implementation limitations and documentation discrepancies:
- Missing measurements, responsible roles, and due dates:

This template does not authorize benchmarks, production load, provisioning, or
application remediation. Record a separately approved execution reference before
performing such work.
