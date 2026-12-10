# Agent Instructions

## Product boundary

Build an agent-work observability product, not a chat transcript viewer, task orchestration engine, or Linear clone. Preserve the immutable event journal as the source of truth; current task state and analytics are rebuildable projections.

## Session start

1. Confirm the absolute repository path and current Git branch.
2. Read `docs/RELEASE_POLICY.md` and the linked Linear issue.
3. Check the worktree for user-owned changes and preserve them.
4. Update Linear with the issue, status, and a short activity summary.

If the folder is not yet a Git repository, report that explicitly. Do not invent a branch or remote.

## Versioning

Use four-part versions: `major.minor.patch.revision`. The first documented baseline is `0.1.0.0`; the current local operations MVP is `0.3.0.0`. Do not assume the product has reached version 1.

## Local verification

Run `corepack pnpm test`, `corepack pnpm typecheck`, and `corepack pnpm build`. For UI changes, run `corepack pnpm dev` and verify the relevant workflow at `http://localhost:5173`.

Secrets live only in ignored `apps/api/.env`; keep the committed template in `apps/api/.env.example`. Linear and GitHub integrations are read-only. Never return their keys to the client or log authorization headers.

- Major: incompatible product or event-contract change.
- Minor: backward-compatible capability.
- Patch: backward-compatible fix.
- Revision: documentation, deployment, or internal refinement with no public contract change.

Every user-visible or contract change requires a `CHANGELOG.md` entry.

## Required documentation

At the end of each major update, maintain:

- Code documentation and API/event schemas.
- `AGENTS.md` for agent operating guidance.
- `docs/USER_GUIDE.md` for user workflow changes.
- `CHANGELOG.md` for major and minor updates.

## Invariants

- Store every accepted webhook before projecting current state.
- Enforce workspace/tenant scope on every query and mutation.
- Verify signatures against the raw request body.
- Make ingestion idempotent using `workspace_id + event_id`.
- Treat timestamps supplied by an agent as event time, not receipt time.
- Never store credentials, authorization headers, raw prompts, or unrestricted conversation transcripts.
- Preserve unknown extension fields in `data.custom` while validating the core envelope.
- Do not let adapters rewrite historical raw events.

## Delivery policy

Twiniti policy TWI-327 applies. Once a repository exists, declare Development and Production branches and whether PRs are required. All agent-owned GitHub actions use `twiniti-code-bot`; never act as George-Twiniti. Build from Development and promote the exact verified commit to Production.

