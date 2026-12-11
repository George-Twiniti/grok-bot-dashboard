# Grok Bot Task Observatory

Version: `0.3.1.1` (local MVP)

Grok Bot Task Observatory is a review-by-exception dashboard for work performed by Grok Bot and other agents. Agents emit small, authenticated lifecycle events; the app turns those events into a searchable task timeline, current-state views, and aggregate analysis.

The product is deliberately not another chat client and not a replacement for Linear or SignalDesk. Chat remains the interaction surface, Linear remains delivery coordination, and this app is the operational record of what agents attempted, produced, deferred, or failed to do.

## MVP outcomes

- See what is running, waiting, blocked, failed, and recently completed.
- Review a task without reading the full conversational scroll.
- Drill from a task summary into its immutable event history and output links.
- Find recurring routines, slow steps, failure clusters, and tasks requiring attention.
- Add new routine-specific fields without changing the core task/event model.

## Documentation

- [Product design](docs/PRODUCT_DESIGN.md)
- [Architecture and data model](docs/ARCHITECTURE.md)
- [Webhook contract](docs/WEBHOOK_CONTRACT.md)
- [Agent integration](docs/agent-integration.md)
- [User guide](docs/USER_GUIDE.md)
- [Release policy](docs/RELEASE_POLICY.md)
- [Agent guidance](AGENTS.md)
- [Changelog](CHANGELOG.md)

## Run the MVP locally

Requirements: Node.js 24+ and pnpm 10+.

On Windows, double-click `start-dashboard.cmd`. The launcher creates the local API environment file from the template when needed, installs missing dependencies, starts both servers, and opens the dashboard in Google Chrome once it is ready. Press `Ctrl+C` in its terminal window to stop the servers.

To start the app manually:

```powershell
Copy-Item apps/api/.env.example apps/api/.env
corepack pnpm install
corepack pnpm dev
```

Open `http://localhost:5173`. The Node API runs at `http://localhost:4100` and creates `apps/api/data/observatory.db` automatically. The database is seeded once with representative local tasks. Use **Connections → Generate test task** to exercise the ingestion-to-dashboard path.

Quality gates:

```powershell
corepack pnpm test
corepack pnpm typecheck
corepack pnpm build
```

## Implementation

- `apps/web`: React 19 and Vite dashboard.
- `apps/api`: Express API, HMAC webhook validation, SQLite journal and task projections.
- `apps/api/data/observatory.db`: ignored local runtime database.

The API loads secrets and integration settings from `apps/api/.env`. It refuses to start outside development if the original development webhook secret is still configured. In production, set `DASHBOARD_PASSWORD` (at least 12 characters); the API and built UI then require HTTP Basic auth using that shared password (any username). Local development can leave it unset for an open dashboard. Optional `LINEAR_API_KEY` and `GITHUB_TOKEN` values enable read-only Needs George and review-queue panels; without them, the dashboard remains functional and shows setup guidance.

For a single-process deploy (for example Render), run `corepack pnpm build` and start the API with `NODE_ENV=production`; it serves `apps/web/dist` at `/` when present.

## Current repository state

This folder was still not a Git repository when documentation revision `0.2.1.1` was completed. Before committing, create or connect the intended Twiniti-Hub repository and explicitly declare its Development branch, Production branch, and PR mode in `docs/RELEASE_POLICY.md`.

## Delivery record

- TWI-1099: product design and webhook contract.
- TWI-1100: runnable React, Node and SQLite MVP.
- TWI-1102: agent health, routines, receipts, Needs George, integrations, usage and snapshots.
- TWI-1103: vertical 25/75 agent and task workspace.
- TWI-1104: documentation and Linear reconciliation.

