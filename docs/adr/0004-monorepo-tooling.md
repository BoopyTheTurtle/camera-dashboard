# 0004. Monorepo tooling: uv workspace and npm workspaces

- **Status:** Accepted
- **Date:** 2026-11-08

## Context

One repository holds Python (the API and the recorder bot) and TypeScript (the dashboard,
the camera app, and shared packages). The codebase must stay modular (N5), and apps must
never import from each other.

## Decision

- **Python:** a virtual uv workspace at the root. Each Python unit is a member with its own
  `pyproject.toml`; ruff, mypy, and pytest settings live once at the root.
- **TypeScript:** npm workspaces. npm ships with Node, and Expo supports npm workspaces
  without extra configuration.
- **Boundaries:** shared code lives in `packages/`. An app may depend on a package; no app
  depends on another app.

## Consequences

- One lockfile per ecosystem (`uv.lock`, `package-lock.json`), so CI installs exactly what
  developers test.
- If installs slow down as the camera app grows, pnpm is the likely replacement; Expo then
  needs `node-linker=hoisted`.
