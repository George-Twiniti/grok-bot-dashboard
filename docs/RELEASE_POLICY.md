# Release Policy

Status: provisional until a Git repository and remote are connected.

## Confirmed on 2026-11-13

- Workspace: `C:\Users\GeorgeBroadbent\Source\Grok Bot Dashboard`
- Git repository: not present.
- Current branch: none.
- Remote: none confirmed.
- Current product version: `0.3.0.4` local MVP.

## Policy to declare before the first commit

The repository owner must confirm:

- exact Twiniti-Hub repository;
- exact Development branch (`dev`, `develop`, or `development`);
- exact Production branch (`prod` or `production`);
- whether PRs are required;
- required checks, reviewer/CODEOWNER, and deployment environments.

Per TWI-327, implementation begins from and targets Development, and the exact verified commit is promoted to Production. All agent-owned GitHub actions use `twiniti-code-bot`; George-Twiniti is reserved for independent human approval. No production promotion occurs without explicit approval and a Development receipt.

## Release checklist

1. Confirm repository, branch, clean/dirty state, and governing Linear issue.
2. Update the four-part version and `CHANGELOG.md`.
3. Run contract, unit, integration, security, migration, and projection-rebuild tests appropriate to the change.
4. Update code/API, agent, and user documentation.
5. Record commit, environment, migration, and smoke-test evidence in Linear.
6. Follow the declared PR/direct-push policy.
7. Promote only the exact verified Development commit.

