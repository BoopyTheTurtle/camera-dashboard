# 0001. Use LiveKit as the media server

- **Status:** Accepted
- **Date:** 2026-11-08

## Context

The system must carry video and audio from 5–10 phones on mobile data to a dashboard with
under one second of latency (F1, F2), encrypted end to end from day one (N1), and
self-hosted on one EU VPS (N4). Phones on carrier networks often sit behind strict NAT and
need TURN over TLS on port 443.

## Decision

Use the open-source LiveKit server (Apache-2.0) as the selective forwarding unit. Clients
use LiveKit's browser, React Native, and Python SDKs; the API mints room tokens with
`livekit-api`.

LiveKit supplies sub-second WebRTC with simulcast, an embedded TURN server, and built-in
E2EE for media tracks and data channels across all three SDKs. Rolling our own SFU, or
assembling one from mediasoup or Janus, would cost months and still need E2EE work.

## Consequences

- E2EE stops at media and data channels; signalling and API calls remain visible to the
  server, which then sees metadata only.
- LiveKit Egress cannot record E2EE rooms, because the server cannot decrypt the media.
  Recording therefore happens on the cameras themselves (ADR 0005).
- The project follows LiveKit's release cadence; pin SDK versions after the Phase 1
  walking skeleton.
