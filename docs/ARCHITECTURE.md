# Architecture and Data Model

Version: `0.3.0.0`

The desktop operations workspace keeps metrics and routine health full width, then uses a 25/75 agent-to-task split. The inventory becomes a stacked responsive section below 900px.

## Operational projections

Agent inventory is derived from task sources and routine health from tasks tagged `routine`. Stall and quiet flags are calculated at read time from configurable thresholds. Receipt, Linear key and snapshot identifiers remain event-supplied custom fields but are projected into indexed task records for operational queries.

Linear and GitHub adapters are read-only. Their credentials remain server-side in `apps/api/.env`; API responses contain links and status metadata only. A Linear reconciliation pass may mark a linked local task complete when the authoritative issue reaches a completed or canceled state.

## Recommended shape

Start as a modular monolith with a background worker and PostgreSQL. This minimizes operational surface while keeping ingestion, projection, and UI boundaries explicit.

```text
Grok Bot / agents
       |
       | signed HTTPS webhooks
       v
Ingestion API ----> event_journal (append-only)
       |                    |
       | enqueue            | replay
       v                    v
Projection worker ----> tasks / task_steps / metrics
                               |
                               v
                    Dashboard API + web UI
```

The local MVP uses React/Vite, Express on Node.js, and Node's built-in SQLite driver. Ingestion and projection run in one transaction. This deliberately keeps setup small while retaining the append-only boundary. For hosted multi-user operation, migrate the same model to PostgreSQL and move projection to a durable worker queue.

## Write path

1. Read the raw request body with a strict size limit.
2. Resolve the credential by key ID and workspace.
3. Verify timestamp tolerance and HMAC signature.
4. Parse and validate the core event envelope and supported schema version.
5. Redact configured sensitive paths before persistence.
6. Insert into `event_journal` with a unique `(workspace_id, event_id)` constraint.
7. Return `202 Accepted` for a new event or `200 OK` with `duplicate: true` for an existing identical event.
8. Queue projection after commit; never make the agent wait for analytics.
9. Quarantine an event whose identifier exists with a different body hash.

## Ordering and projection

Use `occurred_at` and `sequence` for task-local ordering, with `received_at` as the audit clock. Agents should send a monotonically increasing `sequence` per task. The projection worker is deterministic:

- repeated event ID: no-op;
- lower sequence arriving late: store it, then rebuild that task projection;
- missing sequence: mark a visible gap but continue projecting later events;
- incompatible transition: retain the event, mark `projection_error`, and show it in Connections;
- correction: emit a new `task.corrected` event that names the superseded event; never update the journal row.

## Canonical lifecycle

```text
queued -> running -> completed
                  -> failed
                  -> cancelled
running <-> waiting_for_external
running <-> waiting_for_human
running <-> blocked
```

`task.progressed`, `step.*`, `tool.*`, `artifact.created`, and `heartbeat` events add detail without necessarily changing task status.

## Core tables

### `workspaces`

Tenant identity and policy defaults.

### `webhook_credentials`

Key ID, hashed/encrypted secret material, workspace, scopes, created/rotated/revoked timestamps, and last use. Secrets are shown once and never logged.

### `event_journal`

`workspace_id`, `event_id`, `task_id`, `event_type`, `schema_version`, `sequence`, `occurred_at`, `received_at`, `source`, `body_hash`, validated JSON payload, projection state, and rejection metadata. Partition later by receipt month if volume warrants it.

### `tasks`

Rebuildable current state: workspace/task IDs, routine key/version, title, status, summary, source session URL, started/ended/last event times, attention reason, tags, parent/correlation IDs, structured custom data, counters, and projection version.

### `task_steps`

Current summaries of named steps, attempts, status, duration, and latest error. Full history remains in the journal.

### `routine_definitions`

Versioned JSON Schema, UI metadata, thresholds, redaction rules, and ownership for each routine key.

### `operator_annotations`

Acknowledgements, notes, Linear links, and mute rules. These are dashboard-owned records and never masquerade as agent events.

### `dead_letters`

Rejected body hash, safe error summary, headers allow-list, timestamps, retry/replay state, and encrypted payload only when policy permits.

## Query model

Use PostgreSQL materialized/aggregate tables for daily routine metrics initially. Add a columnar analytics store only when measured event volume or query latency justifies it. Full-text search should index titles, summaries, tags, tool names, artifact names, and safe error text—not raw prompts.

## Security and privacy

- TLS only; reject unsigned production requests.
- HMAC-SHA256 over `timestamp + "." + raw_body`; five-minute replay window by default.
- Per-workspace keys, rotation overlap, revocation, endpoint scopes, IP allow-list option, and rate limits.
- Constant-time signature comparison and raw-body verification.
- Redact common secrets centrally and allow routine-specific JSON paths.
- Keep payload summaries and artifact references; store large outputs in object storage with short-lived access URLs.
- Encrypt sensitive columns and backups, log administrative access, and enforce tenant scope in database access helpers.
- Default retention: task summaries 365 days, detailed events 90 days, dead letters 14 days; make these workspace policies.

## Reliability

- The sender retries timeouts, `429`, and `5xx` with exponential backoff and jitter for up to 24 hours.
- The receiver acknowledges only after durable journal commit.
- Projection retries are independent from webhook delivery.
- Health metrics cover accepted, duplicate, rejected, signature failure, projection lag, sequence gaps, stale tasks, and dead-letter age.
- Backups must be tested with a journal-to-projection rebuild drill.

## Decisions to confirm before implementation

- Hosting and region.
- Expected events/day, largest safe payload, and retention constraints.
- Identity provider and number of workspaces/users.
- Whether Grok Bot can produce stable task IDs and monotonic sequences natively.
- Which artifact store and source-session deep link are available.

