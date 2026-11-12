# CLAUDE.md

Project guidance for Claude Code. The workspace-level `C:\Users\Edgar\Claude\CLAUDE.md`
still applies; this file wins on conflicts.

## What this is

Camera Sensor Dashboard: phones stream end-to-end encrypted video through LiveKit into a
web dashboard. Read `docs/spec.md` for requirements (IDs F1–F11, N1–N7) and
`docs/implementation-plan.md` for the phase currently in progress. Decisions live in
`docs/adr/`. Start each session by reading the newest entry in `docs/progress.md`; its
"Resume here" names the next task. When asked to log progress, add a dated entry at the
top of that file, then commit and push.

## Commands

Run from the repository root. PowerShell 5.1 has no `&&`; run these one at a time or chain
with `;`.

| Task | Command |
| --- | --- |
| Install Python | `uv sync --all-packages` |
| Install Node | `npm install` |
| Python lint | `uv run ruff check .` and `uv run ruff format --check .` |
| Python types | `uv run mypy` (paths set in root `pyproject.toml`) |
| Python tests | `uv run pytest` (one test: `uv run pytest apps/api/tests/test_health.py::test_healthz_reports_ok_and_version`) |
| TS lint, types, tests | `npm run check` |
| One TS test file | `npm test -w apps/dashboard -- src/lib/grid.test.ts` |
| Regenerate protocol types | `npm run generate -w packages/protocol` (needs `uv sync` first) |
| Run API | `uv run uvicorn camdash_api.main:app --reload` |
| Run dashboard | `npm run dev -w apps/dashboard` |
| Browser tests | `npm run e2e -w apps/dashboard` (needs the compose stack; see `apps/dashboard/README.md`) |
| Set up or deploy to the VPS | see `infra/vps/README.md` |
| Run the compose stack | see `infra/compose/README.md`; smoke test: `python infra/compose/smoke_test.py` |

## Architecture rules

- **API is ports and adapters.** `domain/` imports no framework or adapter code; `ports/`
  holds `Protocol` interfaces; `adapters/` implements them; `main.py` wires them. Keep
  dependencies pointing inward.
- **No app imports another app.** Shared code goes in `packages/`.
- **Contract first.** Control messages are defined in `packages/protocol` as JSON Schema;
  the REST API's contract is FastAPI's OpenAPI schema, with a generated TypeScript client
  (ADR 0007). Never hand-write a type a schema generates.
- **The server never sees plaintext media or keys.** Any change that would let the API,
  LiveKit, or server storage read media, media keys, or recording keys breaks the core
  requirement. Stop and raise it instead.
- **Trust the roster, not the server.** A device seals keys only to public keys on a
  roster it has verified (ADR 0002). Never seal to a key just because the API returned it.
- **Browser camera first.** Camera features land on the browser camera page before the
  native app (ADR 0006).
- **Crypto goes through libsodium** via `packages/crypto-ts` or the Python equivalent.
  No custom primitives.
- **Spikes live in `spikes/`** and never merge into `apps/`, `packages/`, or `services/`.
- **Dev-only shortcuts** carry a comment naming the phase that removes them.

## Conventions

- Python 3.12, mypy strict, ruff (config in root `pyproject.toml`).
- TypeScript strict with `noUncheckedIndexedAccess`; ESLint flat config per package.
- Conventional commits; one pull request per plan task. `main` has no branch protection
  (GitHub Free, private repo), so never push to it directly: branch, open a PR, merge on
  green CI.
- Secrets stay out of git: `.env` locally (see `.env.example`), sops for deployment.
- Prose in docs follows `C:\Users\Edgar\Claude\Writing\STYLE.md`.
