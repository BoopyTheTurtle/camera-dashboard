# LiveKit config

LiveKit's configuration lives inline in `infra/compose/compose.yaml`, under `configs`. It
needs the domain, and LiveKit's config file accepts no variables, so Compose fills the
domain in. The API key and secret arrive separately through the `LIVEKIT_KEYS` environment
variable, which keeps secrets out of the file.

Choices worth knowing:

- **One UDP port for media** (`rtc.udp_port: 7882`), not a port range. One port is simple
  to publish from a container and to open in a firewall, and it is ample for ten cameras.
- **TURN over TLS with `external_tls`.** LiveKit listens for plain TURN on 5349; Caddy
  terminates TLS on 443 and forwards. LiveKit still tells clients to use port 443.
- **UDP first.** Clients try direct UDP, then TURN; TURN over TLS on 443 is the last
  resort for networks that block everything else.
