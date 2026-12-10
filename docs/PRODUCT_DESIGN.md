# Product Design

Version: `0.3.0.0`

## Implementation status

The local MVP is implemented through `0.3.0.0`. Shipped capabilities include signed webhook ingestion, the SQLite event journal, task projections, agent inventory and health, routine health, receipts, Needs George, usage events, snapshot reconciliation, optional read-only Linear/GitHub adapters, the responsive 25/75 agent/task operations workspace, and the light editorial visual system.

The later roadmap items in this document remain directional unless explicitly listed as shipped above.

## Problem

Grok Bot work currently appears as a continuously scrolling WhatsApp-like session. The stream is useful while collaborating live but poor for asynchronous review: completed work disappears above the fold, failures compete with conversation, routine work is hard to compare, and there is no durable view of time, outputs, or repeated patterns.

## Product proposition

Create a task observatory. Grok Bot emits lifecycle events as it works. The app records those events, derives a current task view, and presents exception-led dashboards so a person can review the work when time permits.

Linear and GitHub remain the system of record for delivery work. The dashboard links to those systems and shows only what exists nowhere else: agent activity, routine health, receipts, Needs George, and usage.

The dashboard answers five questions first:

1. What needs my attention?
2. What is the agent doing now?
3. What finished, and what was produced?
4. What failed or stalled, and where?
5. Which routines are becoming common, slow, or unreliable?

## Users and jobs

### Operator

Reviews tasks between other work, opens only notable items, follows output links, and acknowledges or annotates exceptions.

### Agent integrator

Adds one webhook client to Grok Bot, maps native activity to the canonical lifecycle, and registers routine-specific display metadata when useful.

### Administrator

Creates scoped webhook credentials, sets retention/redaction rules, inspects delivery failures, and replays rejected events after correction.

## MVP navigation

- **Inbox:** failed, blocked, approval-required, overdue, and low-confidence tasks.
- **Live:** queued and active tasks with current step and last heartbeat.
- **History:** completed/cancelled tasks, filters, full-text search, and saved views.
- **Routines:** grouped task types with volume, success rate, median/p95 duration, common tools, and common failure reasons.
- **Task detail:** executive summary, status, timeline, structured inputs/outputs, artifacts, tool calls, costs/tokens when supplied, related tasks, and source-session link.
- **Connections:** webhook endpoints, credential rotation, schema versions, delivery health, dead-letter queue, and test-event sender.

The operational Inbox, Live and History views keep metrics and routine health full width, then divide the desktop workspace into a 25% vertical agent inventory and 75% task list.

## Review-by-exception rules

A task enters Inbox when any of these are true:

- status is `failed`, `blocked`, or `waiting_for_human`;
- no event has arrived within the routine's stale threshold;
- duration exceeds the routine's p95 or configured SLA;
- the agent marks confidence below a configured threshold;
- an output is missing, validation failed, or a retry budget is exhausted.

An operator can acknowledge, annotate, link to a Linear issue, or mute a repeated benign exception. Acknowledgement does not alter the agent's task status or the immutable event history.

## Adaptive routine model

Every task shares a small stable core: identity, routine key, title, lifecycle state, timing, source, summary, tags, relationships, and output references. Routine-specific properties live under `data.custom` and are interpreted by a registered routine definition.

A routine definition contains:

- stable `routine_key` such as `customer_research` or `weekly_site_audit`;
- display name, description, owner, and stale/SLA thresholds;
- JSON Schema for custom fields;
- preferred table columns, filters, badges, and chart dimensions;
- redaction paths and retention overrides;
- optional versioned adapter from a native agent payload.

Unknown routines still work through the generic task detail page. Frequently repeated unknown routines are proposed for registration; registration is a human-approved configuration change, not an autonomous database migration.

## Non-goals for MVP

- Recreating the complete chat transcript.
- Sending instructions back to the agent or becoming its scheduler.
- Replacing Linear project delivery or SignalDesk task control.
- Storing chain-of-thought, credentials, or unrestricted prompts.
- Letting an LLM invent canonical statuses or mutate historical events.

## Success measures

- At least 95% of emitted events are accepted on first delivery.
- Duplicate delivery creates no duplicate task activity.
- A failed or waiting task appears in Inbox within 10 seconds of receipt.
- An operator can understand a completed routine task in under one minute without opening the source chat.
- Median webhook-to-visible latency is below 2 seconds at MVP load.
- The current-state projection can be rebuilt entirely from the event journal.

## Delivery phases

### 0.1.x - Foundation

Signed ingestion, event journal, task projection, dead-letter handling, basic Inbox/Live/History, task detail, and test sender.

### 0.2.x - Analysis

Saved views, routine registration, duration/failure/tool analytics, CSV export, annotations, and Linear links.

### 0.3.x - Operations

Alert policies, digests, replay UI, credential rotation workflow, data-retention jobs, and multi-agent comparison.

### Later

Optional bidirectional actions, anomaly detection, and recommended routine definitions only after the read-only observability model is proven.

