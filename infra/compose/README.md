# Compose

The Docker Compose stack for Phase 1: Caddy, LiveKit, and the API. Phase 2 adds Postgres
and splits `compose.yaml` into a base file plus `dev` (homelab) and `prod` (VPS) overlays.
Phase 5 adds tusd.

## What runs

| Service | Image | Role |
| --- | --- | --- |
| `caddy` | built from `infra/caddy/Dockerfile` | TLS, the dashboard's static files, and routing by server name on port 443 |
| `livekit` | `livekit/livekit-server` | Media server, signalling, and the embedded TURN server |
| `api` | built from `apps/api/Dockerfile` | Control plane |

Three names on one domain reach the stack, all on port 443:

| Name | Goes to |
| --- | --- |
| `app.<domain>` | The dashboard; `/api/*` goes to the API with the prefix stripped |
| `livekit.<domain>` | LiveKit signalling (WebSocket) |
| `turn.<domain>` | TURN over TLS: Caddy terminates TLS and forwards to LiveKit |

## Ports to open on the VPS

| Port | Purpose | Needed |
| --- | --- | --- |
| 443/tcp | HTTPS, signalling, TURN over TLS | Yes |
| 80/tcp | Certificate challenge and redirect to HTTPS | Yes |
| 7882/udp | All WebRTC media, on one multiplexed port | Yes |
| 7881/tcp | WebRTC over TCP | Optional fallback |
| 3478/udp | TURN over UDP | Optional fallback |

## Run it locally

Run every command from the repository root.

1. Copy `infra/compose/.env.example` to `infra/compose/.env`. Set `CAMDASH_DOMAIN=localhost`,
   `CAMDASH_TLS=internal`, `CAMDASH_USE_EXTERNAL_IP=false`, and `CAMDASH_NODE_IP` to this
   machine's LAN address. Generate the LiveKit key and secret, and the dev access token,
   as the file describes.
2. Start the stack:

   ```bash
   docker compose --env-file infra/compose/.env -f infra/compose/compose.yaml up -d --build --wait
   ```

3. Run the smoke test:

   ```bash
   python infra/compose/smoke_test.py
   ```

4. Stop it:

   ```bash
   docker compose --env-file infra/compose/.env -f infra/compose/compose.yaml down
   ```

The smoke test checks the API, the dashboard, LiveKit signalling, the HTTP redirect, and
TURN over TLS on port 443. With `CAMDASH_DEV_ACCESS_TOKEN` set in its environment to the
stack's value, it also checks that the API issues a join token only to a caller holding
the access token, and that LiveKit accepts the token and rejects a tampered one. CI runs
the same test on every pull request.

## Run it on the VPS

1. Point `app`, `livekit`, and `turn` under your domain at the VPS, and open the ports
   above.
2. In `infra/compose/.env`, set `CAMDASH_DOMAIN` to the domain and `CAMDASH_TLS=acme`.
   Leave `CAMDASH_USE_EXTERNAL_IP` and `CAMDASH_NODE_IP` unset. Generate a fresh LiveKit
   key and secret and a fresh dev access token on the VPS; never reuse local test values.
   The dev access token is the only thing guarding the stack until Phase 2, so share it
   with nobody outside the team and take the stack down between tests.
3. Start the stack with the same `up` command.

## Verified, and still to verify

Verified locally, with certificates from Caddy's test CA:

- every route in the table above, the redirect, and the security headers;
- TURN over TLS on 443 answers a STUN request from LiveKit;
- a client joins a room through Caddy with a signed token, a wrongly signed token gets a
  401, and LiveKit advertises `turns:turn.<domain>:443`;
- the API sees the client's real address through the proxy chain.

Still to verify on the VPS, because each needs a public address:

1. Caddy obtains public certificates for all three names through the port 443 router.
2. LiveKit discovers the right public address (`use_external_ip`).
3. Media flows over 7882/udp from phones on mobile data.
4. TURN relaying works from inside a bridge-networked container. If it fails, move
   LiveKit to host networking.

No client has sent media through this stack yet; that starts with Phase 1, task 3.
