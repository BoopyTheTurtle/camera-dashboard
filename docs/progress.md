# Progress log

Newest entry first. Each entry records what changed, what is decided, and where to resume.

## 2026-11-08 — Spec imported, plan written, repository live

**Done**

- Imported the spec from the Claude Docs document *Camera Sensor Dashboard — Spec* into
  `docs/spec.md`. The architecture diagram stayed behind; the spec links to the source doc.
- Wrote `docs/implementation-plan.md`: nine phases ordered by risk, with exit criteria and
  requirement traceability.
- Wrote ADRs 0001–0004: LiveKit, the E2EE key scheme (proposed), React Native over
  Flutter, and monorepo tooling.
- Scaffolded the monorepo: FastAPI API in ports-and-adapters layout with a health endpoint;
  React + Vite dashboard with a grid placeholder; uv and npm workspaces; CI, Dependabot,
  pre-commit hooks, and a pull request template. Placeholder READMEs mark the modules later
  phases build.
- Created the private repository
  [BoopyTheTurtle/camera-dashboard](https://github.com/BoopyTheTurtle/camera-dashboard);
  CI passes on all three jobs.

**Decided**

- Stay on GitHub Free. `main` has no branch protection, because Free offers none for
  private repositories; work through pull requests by habit.
- Commits use the GitHub noreply address, set in this repository's git config only.

**Open**

- Confirm the Ed25519 signing key pair per device (ADR 0002) before Phase 2.
- Gather Phase 1 prerequisites: Apple Developer account, EU VPS and domain, SIM cards on two
  carriers.
- Moderate `npm audit` advisory in ESLint's minimatch dependency (dev tooling only); left
  for Dependabot.

**Resume here**

Phase 0, task 8: build `packages/protocol` — JSON Schema for the version 1 control-message
envelope, code generation to TypeScript and Python, and a CI check for stale generated
code. Phase 0 then closes, and Phase 1 spikes follow once the prerequisites arrive.
