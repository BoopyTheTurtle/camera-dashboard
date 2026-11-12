# Camera Sensor Dashboard

A self-hosted, end-to-end encrypted system that streams video and audio from 5–10 phones
on mobile data into one dashboard, with remote camera control and configurable recording.
The server routes and stores only ciphertext.

- **What and why:** [docs/spec.md](docs/spec.md)
- **Build order:** [docs/implementation-plan.md](docs/implementation-plan.md)
- **Decisions:** [docs/adr/](docs/adr/)

## Layout

| Path | Holds | Status |
| --- | --- | --- |
| `apps/api/` | FastAPI control plane: auth, pairing, sessions, tokens | Skeleton |
| `apps/dashboard/` | React + Vite PWA for PC and phone, including the browser camera | Camera and dashboard work end to end, with dev-only login |
| `apps/camera/` | Expo React Native camera app (Phase 6) | Placeholder |
| `services/recorder/` | Optional Python recorder bot (after v1) | Placeholder |
| `packages/protocol/` | Versioned control-message schemas and generated types | v1 envelope |
| `packages/crypto-ts/` | Shared key wrapping, signing, and file encryption | Placeholder |
| `infra/` | Compose stack: Caddy, LiveKit, and the API | Phase 1 draft, tested locally |
| `docs/` | Spec, plan, ADRs | Current |

## Requirements

- Python 3.12 and [uv](https://docs.astral.sh/uv/)
- Node 24 (see `.nvmrc`) and npm
- Docker, for the compose stack

## Setup and checks

```bash
uv sync --all-packages
```

```bash
npm install
```

```bash
uvx pre-commit install
```

Run the same checks CI runs:

```bash
uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest
```

```bash
npm run check
```

## Run locally

```bash
uv run uvicorn camdash_api.main:app --reload
```

```bash
npm run dev -w apps/dashboard
```

## Run the whole stack

[infra/compose/README.md](infra/compose/README.md) explains how to start Caddy, LiveKit, and
the API together on this machine and how to smoke-test them.
[infra/vps/README.md](infra/vps/README.md) covers a real server, from renting it to a
running stack.

## Contributing

Every change lands through a pull request against `main`, with conventional commit
messages and green CI. A change to a design decision adds or updates an ADR.
