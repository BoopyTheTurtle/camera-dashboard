# API

FastAPI control plane: login, QR pairing, sessions, LiveKit token minting, and the
recording index. It never handles plaintext media.

## Layout

| Path | Holds |
| --- | --- |
| `src/camdash_api/domain/` | Entities and use cases; imports no framework or adapter code |
| `src/camdash_api/ports/` | `Protocol` interfaces the domain depends on |
| `src/camdash_api/adapters/` | Postgres, LiveKit, and storage implementations of the ports |
| `src/camdash_api/http/` | FastAPI routers that translate requests into domain calls |
| `src/camdash_api/main.py` | App factory; wires adapters to ports |

Dependencies point inward: `http` and `adapters` import `domain` and `ports`, never the
reverse.

## Run

From the repository root:

```bash
uv sync --all-packages
uv run uvicorn camdash_api.main:app --reload
```
