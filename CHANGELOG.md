# Changelog

All notable changes use four-part semantic versions.

## 0.3.2.0 - 2026-12-14

### Added

- Workflow visualizer mode: department-grouped picker with bot counts, left-to-right graph from `flows.json`, legend, side card, and zoom or pan controls.
- `workflowGraph` layout helpers with Vitest coverage for picker grouping and sample graphs.

## 0.3.1.1 - 2026-12-11

### Added

- HTTP Basic shared-password gate (`DASHBOARD_PASSWORD`) for the dashboard UI and API; webhooks and health check remain open.
- Production API serves the built web app from `apps/web/dist` with SPA fallback for single-host deploys.

## 0.3.1.0 - 2026-12-10

### Added

- Workflows view with static team map and designed-flow playback (gates, branches, review flags).
- Hand-written flow catalog at `apps/web/src/workflows/flows.json` with the four agreed worked examples.
- Pure validation helpers and Vitest coverage for workflow data checks.

### Documentation

- User guide section for browsing designed workflows and updating flow JSON.

## 0.3.0.4 - 2026-11-16

### Fixed

- Made Windows launcher readiness detection test every IPv4 and IPv6 address resolved for localhost, fixing the 60-second timeout when Vite listens only on `::1`.

## 0.3.0.3 - 2026-11-16

### Fixed

- Replaced the Chrome launcher's hanging PowerShell web-response check with a direct Vite port-readiness check, allowing Chrome to open reliably after local startup.

## 0.3.0.2 - 2026-11-16

### Changed

- The Windows launcher now waits for the local web server to become ready and automatically opens the dashboard in Google Chrome.
- Added clear fallback guidance when Chrome is unavailable or the dashboard does not become ready within 60 seconds.

## 0.3.0.1 - 2026-11-16

### Added

- Added a double-clickable Windows launcher, `start-dashboard.cmd`, that prepares first-run local configuration and dependencies before starting the API and web development servers.

### Documentation

- Documented launcher use, shutdown behavior, and the local webhook-secret reminder in the README and user guide.

## 0.3.0.0 - 2026-11-14

### Changed

- Redesigned every dashboard view with a light newspaper/editorial visual system.
- Added warm paper surfaces, serif display typography, print-style rules and compact status stamps.
- Replaced neon accents with accessible muted green, ochre, blue and red operational colors.
- Preserved the full-width health summary, 25/75 agent/task workspace and responsive behavior.

## 0.2.1.1 - 2026-11-13

### Documentation

- Reconciled README, product design, architecture, webhook, user, release and agent documentation with the implemented MVP.
- Added the consolidated Linear delivery record and corrected stale repository-state references.
- Clarified shipped features versus later roadmap work.
- Added the agent integration guide for the live Tailscale webhook path, the Computer sender, and the Linear/GitHub design split.

## 0.2.1.0 - 2026-11-13

### Changed

- Reworked operational views into a 25% vertical agent inventory and 75% vertical task workspace.
- Kept metric cards and routine health full width above the workspace.
- Added responsive one-column stacking for narrower screens.

## 0.2.0.0 - 2026-11-13

### Added

- Per-agent inventory, last-seen/quiet health, function lists, grouping and filtering.
- Configurable stalled-task detection and routine health strip with next-run metadata.
- Receipt links and unverified completed-task warnings.
- Oldest-first Needs George lane with local source links.
- Optional read-only Linear Needs-George and GitHub review-queue integrations.
- Latest usage-event endpoint and dashboard card.
- Snapshot reconciliation endpoint for closing missing agent tasks.
- HTTP-level security tests for rotated secrets and replay-window timestamps.

### Security

- API configuration now loads from ignored `apps/api/.env`.
- Non-development startup refuses the original default webhook secret.

### Changed

- Expanded the API suite from 3 to 8 tests.

## 0.1.1.0 - 2026-11-13

### Added

- React/Vite exception-first dashboard with Inbox, Live, History, Routines, Connections and task detail views.
- Node/Express API with signed webhook ingestion and connection metadata.
- Local SQLite append-only event journal and rebuildable task projection.
- Seeded demo tasks and an end-to-end test-event generator.
- Acknowledgement workflow for reviewed exceptions.
- Automated tests for idempotency, event-ID conflicts, out-of-order replay and signature format.

### Changed

- Updated local setup, user workflow, agent guidance and release documentation for the runnable MVP.

## 0.1.0.0 - 2026-11-13

### Added

- Initial product boundary and MVP definition.
- Versioned, signed, idempotent webhook design.
- Append-only event journal and rebuildable task projections.
- Dashboard information architecture and adaptive routine model.
- Security, retention, replay, and dead-letter requirements.
- Agent, user, release, architecture, and webhook documentation.

