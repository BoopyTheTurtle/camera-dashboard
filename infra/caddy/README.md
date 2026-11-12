# Caddy

`Dockerfile` builds Caddy with the [layer4](https://github.com/mholt/caddy-l4) plugin and
bakes in the dashboard's static build. `Caddyfile` configures it.

## Why a custom build

HTTPS and TURN over TLS must share port 443, the one port strict mobile networks leave
open. Stock Caddy can only serve HTTP there. The layer4 plugin reads the server name from
each TLS handshake before deciding what to do:

- `turn.<domain>`: terminate TLS and forward the plain TURN stream to LiveKit;
- anything else: pass the connection untouched to Caddy's own HTTPS server, which listens
  on 8443 inside the container.

The pass-through carries the client's address with PROXY protocol, so the API still sees
who connected.

## Variables

| Variable | Meaning |
| --- | --- |
| `CAMDASH_DOMAIN` | Base domain; Caddy serves `app.`, `livekit.`, and `turn.` under it |
| `CAMDASH_TLS` | `acme` for public certificates (default), `internal` for a local test CA |

Phase 2 adds the dashboard's Content Security Policy here.
