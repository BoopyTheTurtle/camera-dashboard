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

## Endpoints

| Method and path | Purpose |
| --- | --- |
| `GET /healthz` | Liveness and version |
| `POST /dev/tokens` | **Dev-only.** Issues a LiveKit join token for a room, an identity, and a role |

`POST /dev/tokens` exists because Phase 1 has no accounts. One shared bearer token,
`CAMDASH_DEV_ACCESS_TOKEN`, guards it, and whoever holds that token can join any room in
any role. Phase 2 removes the endpoint in favour of passkey sessions. With the variable
unset or empty, the route is never mounted and returns 404.

The tokens it issues carry the least each role needs:

| Role | Publish media | Subscribe | Send data |
| --- | --- | --- | --- |
| `camera` | Camera and microphone | No | Yes |
| `viewer` | No | Yes | Yes |

A token lasts ten minutes, which covers the join; LiveKit refreshes it for connected
clients.

## Settings

| Variable | Meaning |
| --- | --- |
| `CAMDASH_ENVIRONMENT` | Free-form environment name; defaults to `dev` |
| `CAMDASH_LIVEKIT_URL` | WebSocket URL clients use to reach LiveKit, e.g. `wss://livekit.example.com` |
| `CAMDASH_LIVEKIT_API_KEY` | LiveKit API key |
| `CAMDASH_LIVEKIT_API_SECRET` | LiveKit API secret; signs join tokens |
| `CAMDASH_DEV_ACCESS_TOKEN` | Dev-only bearer token, at least 32 characters; empty disables `POST /dev/tokens` |

Setting the access token without the three LiveKit variables stops the API at startup.

## Run

From the repository root:

```bash
uv sync --all-packages
uv run uvicorn camdash_api.main:app --reload
```
