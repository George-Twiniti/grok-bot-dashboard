# Webhook Contract

Contract version: `2026-11-13`

## Endpoint

`POST /api/v1/webhooks/agent-events`

Required headers:

```text
Content-Type: application/json
X-Webhook-Key-Id: whk_...
X-Webhook-Timestamp: 1794589200
X-Webhook-Signature: v1=<lowercase hex HMAC-SHA256>
```

The signed bytes are `<timestamp>.<raw request body>`. The body must not be parsed or re-serialized before verification.

## Envelope

```json
{
  "schema_version": "2026-11-13",
  "event_id": "evt_01J...",
  "event_type": "task.started",
  "occurred_at": "2026-11-13T17:20:00.000Z",
  "sequence": 2,
  "workspace_id": "wrk_twiniti",
  "task_id": "tsk_01J...",
  "correlation_id": "run_01J...",
  "causation_id": "evt_01J_previous",
  "source": {
    "agent_id": "grok-bot-primary",
    "agent_version": "2026.11.3",
    "environment": "production",
    "session_id": "session-safe-id",
    "session_url": "https://example.invalid/session/safe-link"
  },
  "task": {
    "routine_key": "weekly_site_audit",
    "routine_version": "1.2.0",
    "title": "Audit public sites",
    "parent_task_id": null,
    "tags": ["web", "weekly"]
  },
  "data": {
    "status": "running",
    "summary": "Checking 14 configured sites",
    "progress": { "current": 3, "total": 14, "unit": "sites" },
    "custom": {
      "region": "uk",
      "site_group": "public"
    }
  }
}
```

## Event types

### Task lifecycle

- `task.queued`
- `task.started`
- `task.progressed`
- `task.waiting_for_external`
- `task.waiting_for_human`
- `task.blocked`
- `task.completed`
- `task.failed`
- `task.cancelled`
- `task.corrected`
- `task.heartbeat`

### Steps and tools

- `step.started`, `step.completed`, `step.failed`
- `tool.started`, `tool.completed`, `tool.failed`

Tool events should contain a safe tool name, duration, result summary, and redacted error—not authorization data or unrestricted arguments.

### Outputs

- `artifact.created`
- `validation.completed`

Artifacts use metadata and an access-controlled reference:

```json
{
  "artifact_id": "art_01J...",
  "name": "site-audit.csv",
  "media_type": "text/csv",
  "size_bytes": 18342,
  "sha256": "...",
  "uri": "object://workspace/path",
  "summary": "14 sites; 2 require attention"
}
```

## Completion example

```json
{
  "schema_version": "2026-11-13",
  "event_id": "evt_01J_complete",
  "event_type": "task.completed",
  "occurred_at": "2026-11-13T17:31:12.000Z",
  "sequence": 19,
  "workspace_id": "wrk_twiniti",
  "task_id": "tsk_01J_example",
  "correlation_id": "run_01J_example",
  "source": {
    "agent_id": "grok-bot-primary",
    "agent_version": "2026.11.3",
    "environment": "production"
  },
  "task": {
    "routine_key": "weekly_site_audit",
    "routine_version": "1.2.0",
    "title": "Audit public sites",
    "tags": ["web", "weekly"]
  },
  "data": {
    "status": "completed",
    "summary": "Audited 14 sites; two findings need review.",
    "outcome": "partial_success",
    "metrics": {
      "duration_ms": 672000,
      "tool_calls": 38,
      "retry_count": 2
    },
    "custom": {
      "sites_checked": 14,
      "findings": 2
    }
  }
}
```

## Responses

- `202`: durably accepted and queued for projection.
- `200`: identical duplicate already accepted.
- `400`: malformed JSON or invalid core schema; do not retry unchanged.
- `401`: unknown/revoked key or invalid signature.
- `409`: reused event ID with a different body hash; quarantine and investigate.
- `413`: payload too large; upload the artifact and send a reference.
- `422`: recognized envelope but incompatible event transition/version.
- `429`: rate limited; retry with backoff and `Retry-After`.
- `5xx`: transient receiver failure; retry with backoff.

Example acceptance body:

```json
{
  "accepted": true,
  "duplicate": false,
  "event_id": "evt_01J...",
  "receipt_id": "rcp_01J..."
}
```

## Compatibility

The date-based `schema_version` identifies the core envelope. Receivers accept the current and previous supported versions. Adding optional fields is backward compatible. Removing, renaming, changing meaning, or tightening a previously valid field requires a new schema version and a documented migration window.

`routine_version` is independent: it versions `data.custom` for one routine. Unknown custom fields must be preserved, but only registered fields become filterable or chartable.

## Operational extensions

`data.custom` may include:

- `receipt_url`: PR, deployment, document, or file receipt.
- `next_run`: ISO-8601 timestamp for a routine's next expected run.
- `linear_key`: linked Linear issue key such as `TWI-1102`.
- `snapshot_id`: identifier of the agent snapshot containing this task.

Usage events use an event type beginning `usage.` and provide `data.metrics.weekly_pct`, `on_demand_usd`, and `on_demand_cap_usd`, with optional per-bot shares in `data.custom.bot_share`.

Close a completed snapshot with `POST /api/v1/snapshots/:id/close` and JSON `{ "agent_id": "grok-ops", "task_ids": ["tsk_present"] }`. Active tasks from that agent missing from the snapshot are closed as cancelled and retain the reconciliation snapshot ID.

