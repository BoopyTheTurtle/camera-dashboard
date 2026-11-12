# Progress log

Newest entry first. Each entry records what changed, what is decided, and where to resume.

## 2026-11-12 — Protocol package built; design review rewrites the plan

**Done**

- Built `packages/protocol` (Phase 0, task 8): `SignedMessage` and `ControlEnvelope`
  schemas, generated TypeScript types and Pydantic models, shared fixtures, and a CI job
  that fails on stale generated code. Open as pull request 3, CI green.
- Fixed the secret-scan job, which lacked permission to read pull request commits.
- Reviewed the whole design and wrote the outcome into the docs: a revised `docs/spec.md`,
  a reordered `docs/implementation-plan.md`, a rewritten ADR 0002, and new ADRs 0005–0007.

**Decided**

- A device joins the team only when a trusted device signs it onto a roster; the server
  cannot add one (N7, ADR 0002).
- Each camera encrypts with its own media key. The pairing QR code carries a one-time
  pairing secret, never a media key (ADR 0002).
- The camera is the only recorder; one pipeline covers phone storage, server storage, and
  gap filling (ADR 0005).
- The browser camera comes first; the native app moves to Phase 6 (ADR 0006).
- OpenAPI is the REST contract; JSON Schema stays the control-message contract (ADR 0007).
- v1 drops the 2FA app, Garage, viewer-side recording, and the recorder bot.

**Open**

- ADR 0002 is still Proposed; confirm it before Phase 2.
- Merge pull request 3, then the design-review pull request stacked on it.
- Dependabot pull requests 1 (TypeScript 7, a major bump) and 2 (uvicorn) await review.
- The Claude Docs original of the spec predates the review: update it or retire it.
- Phase 1 needs a VPS, a domain, and SIM cards on two carriers.

**Resume here**

Phase 0, task 9: add a session ID to the control envelope, with fixtures, and regenerate.
Then Phase 1, the walking skeleton in the browser, once the VPS and domain exist.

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
