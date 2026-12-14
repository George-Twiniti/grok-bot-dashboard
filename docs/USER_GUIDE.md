# User Guide

Version: `0.3.2.0`

The interface uses a light newspaper-style presentation: editorial headlines and section rules establish hierarchy, while operational state remains encoded through labeled stamps and restrained color accents.

## Start locally

On Windows, double-click `start-dashboard.cmd` in the workspace root. The launcher creates `apps/api/.env` from the template if it is missing, installs dependencies on the first run, and starts the API and web app together. It waits for the web app to respond and then opens `http://localhost:5173` in Google Chrome. Press `Ctrl+C` in the launcher window to stop both servers. If Chrome is not installed or cannot be found, the launcher displays the address to open manually.

For manual startup, copy `apps/api/.env.example` to `apps/api/.env`, set a private webhook secret, run `corepack pnpm install`, then `corepack pnpm dev`. The local SQLite database and `.env` are not committed. Replace the template development webhook secret before exposing the API beyond local development.

When `DASHBOARD_PASSWORD` is set (required in production), the browser shows a sign-in prompt for HTTP Basic auth. Enter any username and the shared password from your environment; the API and dashboard UI use the same gate. Agent webhooks (`POST /api/v1/webhooks/agent-events`) and `GET /api/health` stay open for monitors and signed ingestion.

## Operations views

- **Workflows** opens on the **Visualizer**: a left-to-right graph of the designed flow (bots, approval gates, outputs, triggers, and branches) with a department-grouped picker, legend, summary card, and zoom or pan controls. Switch to **Team map** for the static bot org chart (Computer at the center, specialists around it, George above) or **Playback** to step through a flow. Playback pauses at approval gates until you step on; at branches you choose which path to follow. A review badge appears when a send, publish, or merge step can be reached without crossing a gate first (for example the designed support-ticket send step).
- **Needs George** pins human decisions oldest-first and adds read-only Linear and GitHub queues when configured.
- The agent strip groups tasks by reporting agent, shows last-seen state, and filters the task list.
- On desktop, the agent inventory occupies the left 25% of the workspace and tasks occupy the right 75%; smaller screens stack the lists.
- Quiet agents and stalled tasks use the hour thresholds in `apps/api/.env`.
- Routine health includes only events tagged `routine` and shows the last result and optional next run.
- A completed task without `data.custom.receipt_url` is visibly unverified.
- Usage cards use the latest `usage.*` event metrics.

## Daily review

1. Open **Inbox** to see failures, blocked work, human decisions, stale tasks, and unusual durations.
2. Open a task to read its summary and outputs before expanding the timeline.
3. Acknowledge the item when reviewed; add a note or Linear link when follow-up is needed.
4. Use **Live** only when you want to see current work. A missing heartbeat is shown as stale rather than silently treated as running.
5. Use **History** for completed work and **Routines** for trends.

## Reading a task

The header shows the derived current state. The timeline below it is the durable sequence of events. If they disagree, the task displays a projection warning and the event history remains authoritative.

Artifact links point to access-controlled outputs. The dashboard stores summaries and metadata by default, not unrestricted chat transcripts.

## Useful saved views

- Needs me: waiting for human, blocked, failed, or unacknowledged.
- Finished today: completed tasks grouped by routine.
- Slow routines: duration above the routine p95.
- Repeated failures: same routine and error category in the last seven days.
- No output: completed tasks without an artifact or structured result.

## Connecting an agent

Agents that send live work, including Computer over Tailscale, should follow [Agent integration](agent-integration.md).

An administrator creates a workspace-scoped webhook credential. The secret is shown once. Configure the agent with the endpoint, key ID, and secret through its secret manager. Send a test event, confirm it appears under Connections, then enable production delivery.

Rotate credentials by creating the replacement, allowing a short overlap, switching the agent, verifying new-key use, and revoking the old key.

For the local MVP, open **Connections** and choose **Generate test task** to verify that events are persisted and projected into the task views.

## Designed workflow catalog

Flow designs live in `apps/web/src/workflows/flows.json`. Edit that file to add or change steps, gates, branches, and actors; the Workflows view reloads the JSON on refresh. Steps may include an optional `action` field (`send`, `publish`, or `merge`) when the step performs that operation; review flags use `action` only, not wording in `label`. Do not commit secrets or customer content in labels. After editing, run `corepack pnpm --filter @observatory/web test` to confirm validation still passes.

## Routine definitions

Unregistered routines appear with a generic layout. Register a routine when it repeats and benefits from custom columns, filters, thresholds, or charts. Review its schema and redaction paths before activation. Existing raw events are not rewritten; projections may be rebuilt with the new display definition.

