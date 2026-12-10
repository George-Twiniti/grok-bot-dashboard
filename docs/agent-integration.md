# Agent Integration

Version: `0.2.1.1`  
Updated: 13 November 2026

This guide is for agents and operators who send work into the Grok Bot Task Observatory. The full event envelope lives in [Webhook contract](WEBHOOK_CONTRACT.md). This page covers the live Computer feed, how to reach the local API, the product split with Linear and GitHub, and the remaining security gap.

## Design split

Linear and GitHub remain the system of record for delivery work: issues, pull requests, reviews, and owners. The dashboard does not copy that work into a second backlog. It links out to those systems and shows only what exists nowhere else:

- Agent activity and last-seen health
- Routine health
- Receipts and unverified completions
- The Needs George lane (local waiting-for-human work, plus read-only Linear and GitHub queues)
- Usage

Do not invent a parallel task list on the dashboard for work that already has a Linear issue or a GitHub pull request.

## Webhook contract (summary)

Endpoint:

```text
POST /api/v1/webhooks/agent-events
```

Required headers:

- `X-Webhook-Key-Id` — credential id (local development default is `whk_local`)
- `X-Webhook-Timestamp` — Unix seconds; the API rejects timestamps outside a ±300 second window
- `X-Webhook-Signature` — `v1=` plus the lowercase hex HMAC-SHA256 of `` `${timestamp}.${rawBody}` ``, using the workspace webhook secret

Sign the exact raw request body. Do not parse and re-serialize JSON before computing the signature.

Usual responses:

- `202` — new event accepted
- `200` — identical duplicate of an already accepted `event_id`
- `409` — the same `event_id` was reused with different content
- `401` — unknown key or invalid signature

Task lifecycle event types used by the Computer sender: `task.queued`, `task.started`, `task.waiting_for_external`, `task.waiting_for_human`, `task.blocked`, `task.completed`, `task.failed`, `task.cancelled`. Other event types (`task.progressed`, steps, tools, artifacts, validation, usage) are defined in the [webhook contract](WEBHOOK_CONTRACT.md).

## Tailscale access

The API listens on port `4100`. From the Computer box, the only reliable route is Tailscale MagicDNS:

```text
http://gbroadbent5.taild942c7.ts.net:4100
```

The box cannot route to the PC by Tailscale IP. Use the full MagicDNS name.

The Vite development UI on port `5173` binds to localhost (`::1` only). It is not reachable from the box over Tailscale. Operators on the PC open `http://localhost:5173`. The web app proxies `/api` to port `4100`.

## Computer sender

The Computer box sends snapshots with:

```text
/workspace/dashboard/push_events.py <snapshot.json>
```

Environment variables (all optional overrides):

| Variable | Role |
| --- | --- |
| `DASH_URL` | Full webhook URL. Defaults to the MagicDNS API path above, including `/api/v1/webhooks/agent-events`. |
| `DASH_KEY_ID` | Webhook key id. |
| `DASH_SECRET` | Webhook secret. Must be set in any non-development use. |

The snapshot is a JSON list of objects with `task_id`, `title`, `status`, `routine_key`, `summary`, and optional `tags` and `custom`. The sender sets `source.agent_id` to `computer-coo` and `workspace_id` to `wrk_twiniti`.

Idempotency and ordering:

- `event_id` is `evt_` plus the first 32 hex characters of the SHA-256 of the canonical event content (excluding `event_id`, `occurred_at`, and `sequence`). Repeating the same snapshot is safe.
- `sequence` is the Unix epoch at the start of the run plus the item index.

Status mapping from Computer todos to webhook event types:

| Computer status | Event type |
| --- | --- |
| `pending` | `task.queued` |
| `queued` | `task.queued` |
| `in_progress` | `task.started` |
| `running` | `task.started` |
| `waiting_for_human` | `task.waiting_for_human` |
| `waiting_for_external` | `task.waiting_for_external` |
| `blocked` | `task.blocked` |
| `completed`, `done` | `task.completed` |
| `failed` | `task.failed` |
| `cancelled` | `task.cancelled` |

Optional `data.custom` fields the dashboard already projects: `receipt_url`, `next_run`, `linear_key`, `snapshot_id`. Usage events and snapshot close are documented in the [webhook contract](WEBHOOK_CONTRACT.md).

### First live snapshot (13 November 2026)

The first full Computer snapshot, `/workspace/dashboard/snapshot.json`, was accepted by the API over Tailscale. It contained 44 items: 32 COO todos, 1 completed Idea Browser item, and 11 routines (the `sales@` routine marked failed). Each event returned `202` for a new item or `200` for an identical retry.

## Security gap

Never put a webhook secret in documentation, chat, Linear, or source control. The committed template is `apps/api/.env.example`. The API loads configuration from the ignored file `apps/api/.env`.

Outside development, the API refuses to start if the original development webhook secret is still configured. A request signed with that default should receive `401` in that mode.

Residual gap, as of 13 November 2026:

- The local API was first exercised, including the 44-event snapshot, with the development default secret.
- The Computer sender still falls back to that same development default if `DASH_SECRET` is unset.

Before any wider use, set a private secret in `apps/api/.env` and in `DASH_SECRET` on the Computer box, and confirm that a request signed with the old default is rejected outside development. Do not commit `.env` or export the secret into tickets or chat.

## Related Linear issues

- Parent for this live integration and remaining follow-up: _pending — will be filled after the Linear issue is created_
- [TWI-1099](https://linear.app/twiniti/issue/TWI-1099/design-grok-bot-task-observability-dashboard-and-webhook-contract) — design and webhook contract (Done)
- [TWI-1100](https://linear.app/twiniti/issue/TWI-1100/build-grok-bot-task-observatory-mvp) — local MVP (Done)
- [TWI-1102](https://linear.app/twiniti/issue/TWI-1102/extend-task-observatory-with-agent-health-routines-receipts-and-read) — 0.2.0.0 operations features (Done)
- [TWI-1103](https://linear.app/twiniti/issue/TWI-1103/task-observatory-vertical-agent-and-task-workspace-layout) — vertical agent and task layout (Done)

## 0.2.0.0 operations backlog (delivered under TWI-1102)

These items were the Codex build list for `0.2.0.0`. They were implemented and closed on [TWI-1102](https://linear.app/twiniti/issue/TWI-1102/extend-task-observatory-with-agent-health-routines-receipts-and-read) on 13 November 2026. They are listed here as the shipped contract, not as open work.

1. **Webhook secret** — Load from `apps/api/.env` and keep a committed `.env.example`. Fail closed outside development; a request signed with the original development default receives `401`.
2. **Agent activity** — Group by `source.agent_id` with last-seen time, plus quiet (no events for N hours) and stalled (no task events for 3 days) flags.
3. **Routine health strip** — Use `routine_key` plus the `routine` tag; show last run, result, and `data.custom.next_run`; failed runs in red.
4. **Receipts** — Accept `data.custom.receipt_url`. A completed task without one is marked unverified.
5. **Needs George lane** — `waiting_for_human` plus the `needs-george` tag, oldest first.
6. **Read-only Linear integration** — Needs-George label and open issues per owner; link rather than copy; reconcile via `data.custom.linear_key`.
7. **Read-only GitHub integration** — Open pull requests in the Twiniti-Hub organization awaiting George's review, with checks and links.
8. **Usage panel** — Usage events with `data.metrics.weekly_pct`, `on_demand_usd`, `on_demand_cap_usd`, and per-bot share.
9. **Snapshot reconciliation** — `data.custom.snapshot_id` plus `POST /api/v1/snapshots/:id/close`.
10. **Tests** — Extend `apps/api/test/api.test.js` to cover a bad secret, a stale timestamp, duplicate or conflicting `event_id`, stall detection, the receipt flag, and snapshot close.
