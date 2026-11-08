# Camera Sensor Dashboard — Spec

Nov 8, 2026 · @Hal

## Overview and goals

A self-hosted, end-to-end encrypted system that streams sub-second video and audio from 5–10 iPhone and Android phones on mobile data into one dashboard for a small team, with configurable recording and full remote camera control. It is built on FOSS: LiveKit as the media server, a Python control plane, and thin TypeScript clients.

- **Primary use:** events and field operations, phones on power, cellular uplink (3G/4G/5G)
- **Viewers:** small team with equal access, on PC browser or phone
- **Security bar:** the server never sees plaintext video or audio
- **Out of scope for v1:** talkback audio to phones, public or client viewers, role-based permissions

## Requirements

v1 must deliver every "Must" row; "Should" rows land before first field use.

| ID | Requirement | Priority |
| --- | --- | --- |
| F1 | 5–10 concurrent camera phones (iOS + Android), video + audio | Must |
| F2 | Glass-to-glass latency under 1 s on a decent 4G/5G link | Must |
| F3 | Dashboard grid view, focus/fullscreen on one feed, works on PC browser and phone | Must |
| F4 | Pair a phone as a camera by scanning a QR code shown on the dashboard | Must |
| F5 | Remote control per camera: start/stop, flip, resolution, zoom, torch, focus | Must |
| F6 | Recording target configurable per session: viewer device, server storage, camera phone, or several | Must |
| F7 | Phone records locally during signal loss and uploads the gap after reconnecting | Must |
| F8 | Phone keeps streaming for the whole session (no lock-screen interruption) | Must |
| F9 | Camera health on dashboard: battery, temperature, signal, bitrate, connection state | Should |
| F10 | Recording playback with a per-camera timeline that marks gaps and back-filled segments | Should |
| N1 | Media and data channels end-to-end encrypted from day one | Must |
| N2 | Recordings encrypted at rest; server stores only ciphertext | Must |
| N3 | Passkey login with 2FA app + recovery codes as fallback | Must |
| N4 | Self-hostable with Docker Compose on one EU VPS; homelab as dev/test | Must |
| N5 | Modular codebase: swappable storage backends, versioned control protocol | Must |
| N6 | Simple enough for a non-technical operator to pair and run a camera in under 1 minute | Should |

## System architecture

Only phones and trusted team devices hold the room key; everything on the VPS handles ciphertext and metadata.

> Diagram (3 zones, 8 components) lives in the [source doc](https://claude.ai/artifact/GVn9hBCXnjmWMZPvYWLmkQ); it did not survive Markdown export.

LiveKit forwards encrypted media and camera-control messages between phones and the dashboard. FastAPI handles login, QR pairing and short-lived tokens. The bucket only ever receives files that were encrypted before upload.

## Component choices (FOSS stack)

LiveKit is the backbone: an open-source WebRTC media server with built-in E2EE for media and data channels, SDKs for browser, React Native and Python, and its own TURN for networks that block direct UDP. Everything else is standard, well-maintained FOSS.

| Layer | Choice | License | Why |
| --- | --- | --- | --- |
| Media server (SFU) | [LiveKit server](https://github.com/livekit/livekit) | Apache-2.0 | Sub-second WebRTC, simulcast, embedded TURN, E2EE support |
| Backend API | FastAPI (Python) | MIT | Auth, pairing, sessions, LiveKit token minting, storage metadata |
| LiveKit server SDK | `livekit-api` (Python) | Apache-2.0 | Mints short-lived room tokens with minimal grants |
| Optional recorder bot | `livekit` rtc SDK (Python) + PyAV/FFmpeg | Apache-2.0 / BSD / LGPL | Key-holding participant that records on a trusted machine |
| Passkeys | py\_webauthn | BSD-3 | WebAuthn registration and login |
| 2FA fallback | pyotp | MIT | TOTP codes + recovery codes |
| Database | PostgreSQL | PostgreSQL | Users, devices, sessions, recording index |
| Object storage | Any S3-compatible bucket, e.g. Garage (self-hosted) | AGPL-3.0 (Garage) | Holds encrypted recordings only |
| Resumable uploads | tus protocol (tusd server, tus clients) | MIT | Gap uploads that survive repeated drops |
| Encryption at rest | libsodium (PyNaCl / libsodium.js / native) | ISC / Apache-2.0 | XChaCha20-Poly1305 file encryption, X25519 key wrapping |
| Reverse proxy + TLS | Caddy | Apache-2.0 | Automatic HTTPS, simple config |
| Dashboard | React + Vite + `livekit-client` | MIT / Apache-2.0 | Browser + phone dashboard (PWA) |
| Camera app | React Native (Expo dev build) + `@livekit/react-native` | MIT / Apache-2.0 | Native camera control, foreground service, keep-awake |
| Deployment | Docker Compose | Apache-2.0 | Same stack on homelab and VPS |

LiveKit's own Egress recorder is not used: [it doesn't work with E2EE rooms](https://docsearch.algolia.com/mcp/docs/repo/livekit-examples/meet), because the server can't decrypt the media.

## Security model

The server routes and stores only ciphertext: media, control commands and recordings are encrypted on devices with keys the server never holds. What the server can see is metadata: who connected, when, from which IP, and bitrates. [LiveKit's E2EE covers media tracks and data channels, but not signaling or API calls](https://docs.livekit.io/transport/encryption.md).

**Keys**

- Each team member's device generates an X25519 keypair at enrolment; only the public key goes to the server.
- The dashboard generates a random room key per session and wraps it to each member's public key. The server stores only wrapped blobs.
- Pairing QR code = server URL + single-use pairing token (5-minute TTL) + the room key in the URL fragment. The key travels by camera lens, never through the server.
- A paired camera also generates its own keypair, so later key rotations can reach it without a new scan.
- Rotate the room key per session and whenever a member or camera is removed, using LiveKit key indexes.

**Access**

- Login: passkeys (WebAuthn) as primary; 2FA app + one-time recovery codes as fallback. No password-only accounts.
- The backend mints short-lived LiveKit tokens with minimal grants: cameras can publish only, viewers can subscribe and send control messages.
- Camera tokens bind to the paired device and can be revoked from the dashboard.

**Recordings**

- Every recording is encrypted on the device that makes it, with a per-file key (XChaCha20-Poly1305), and that key is wrapped to the team keys.
- "Server storage" means encrypted uploads to the bucket, not server-side decryption.
- A team recovery key is generated once and stored offline (printed or in a password manager). Losing every key means losing every recording, by design.

**Server hardening**

- Only 443/TCP plus LiveKit's UDP media range open; TURN over TLS on 443 for strict mobile networks.
- Unattended security updates, SSH keys only, an intrusion-blocking agent (e.g. CrowdSec), secrets outside the repo.
- Control commands are signed and carry a sequence number, so a replayed or forged command is rejected by the camera.

## Phone platform constraints

iPhones cannot film with the screen locked, so iOS cameras run in the foreground with auto-lock disabled. Android phones can keep filming with the screen off through a camera foreground service. That is why the camera side is a native app rather than a browser tab.

| Capability | iPhone (native app) | Android (native app) | Browser-only fallback |
| --- | --- | --- | --- |
| Keep streaming | App stays in foreground, auto-lock disabled, screen dimmed | Camera + microphone foreground service, works with screen off | Screen Wake Lock only; stops if the tab is left |
| Film on lock screen | Not possible | Yes | No |
| Zoom / torch / focus | Full via native camera APIs | Full via native camera APIs | Chrome on Android: yes. iOS Safari: torch only reliable, no focus |
| Distribution | TestFlight or ad hoc (paid Apple Developer account) | Signed APK sideload | URL |

- **iOS:** [Apple's policy blocks third-party camera use in the background](https://developer.apple.com/forums/thread/61406). The [multitasking camera entitlement](https://getstream.io/video/docs/ios/advanced/background-modes/) has to be requested from Apple for call-style apps and isn't something to plan around. Use Guided Access on the phone to prevent accidental exits.
- **Android:** a [camera foreground service must be started while the app is in the foreground](https://developer.android.com/about/versions/14/changes/fgs-types-required) and shows a persistent notification. Start it when the user taps "Go live".
- **Browser fallback:** [focus control via web APIs exists on Chrome for Android but not iOS Safari](https://www.dynamsoft.com/codepool/camera-focus-control-on-web.html). Keep a browser camera mode for quick ad-hoc use, with controls shown only when the device reports them.
- **Thermals and data:** default to 720p30 with adaptive bitrate. Continuous encoding heats phones, so surface temperature on the dashboard and step quality down automatically.

## Recording and offline gap buffering

Each session picks one or more recording targets, and every recording is encrypted on the device that makes it. All targets plug into one `StorageBackend` interface, so new targets don't touch the rest of the code.

| Target | Who records | Where it lands |
| --- | --- | --- |
| Viewer device | Dashboard, from decrypted subscribed tracks | Local disk on the PC or phone, encrypted |
| Server storage | Camera phone or dashboard uploads encrypted segments | S3-compatible bucket via tus resumable upload |
| Camera phone | The camera app itself | Phone storage, encrypted |
| Recorder bot (optional) | Python participant holding the room key | Trusted machine, e.g. the homelab |

**Gap buffering on the phone**

1. While live, the phone also records locally in short segments (about 10 s each), kept in a rolling buffer whose length the user sets.
2. On signal loss, the app marks the start of the gap and keeps recording.
3. On reconnect, live streaming resumes first; gap segments are then encrypted and uploaded in the background over tus, without starving the live stream.
4. The dashboard timeline shows the gap, then fills it in as segments arrive. Segments are matched by device clock plus server-side timestamps.

Retention is set per team in the dashboard; nothing is deleted automatically unless a retention rule says so.

## Repo structure and engineering practices

One private GitHub monorepo, organised by deployable unit, with shared contracts in their own packages so apps never import from each other.

```
camera-dashboard/
  apps/
    api/            FastAPI: auth, pairing, sessions, tokens, storage index
    dashboard/      React + Vite PWA
    camera/         Expo React Native camera app
  services/
    recorder/       Optional Python recorder bot
  packages/
    protocol/       Versioned control-message schemas (JSON Schema -> TS + Python types)
    crypto-ts/      Key wrapping + file encryption for dashboard and camera
  infra/
    compose/        docker-compose for dev (homelab) and prod (VPS)
    livekit/        livekit.yaml, TURN config
    caddy/          Caddyfile
  docs/
    adr/            Architecture Decision Records
    spec.md
```

- **Ports and adapters** in the API: domain logic in the core; LiveKit, Postgres and storage behind interfaces with swappable adapters.
- **Contract first:** control messages and API defined as schemas; types generated for both Python and TypeScript; protocol carries a version field.
- **Quality gates in GitHub Actions:** ruff + mypy + pytest for Python; eslint + tsc + vitest for TypeScript; dependency and secret scanning; Dependabot.
- **Repo hygiene:** branch protection on main, PRs only, conventional commits, pre-commit hooks, no secrets in git (env files + sops).
- **ADRs** for every major choice (starting with: LiveKit, E2EE key scheme, React Native over Flutter).

## Risks and verification spikes

Three risks could change the design, so each gets a throwaway spike on real phones before the main build starts.

| Risk | Impact | Spike / fallback |
| --- | --- | --- |
| Zoom/focus/torch on the WebRTC capture track in React Native may need custom native code | F5 slips or needs Swift/Kotlin module | Spike: control camera while publishing to LiveKit on 1 iPhone + 1 Android. Fallback: small native module per platform |
| Streaming and local segment recording at the same time on one camera | F7 harder on iOS | Spike: run both for 30 min. Fallback: record encoded frames from the WebRTC pipeline |
| E2EE interop between React Native, Chrome and Safari | Black video for some viewers | Spike: mixed-device E2EE room with 3 cameras, 2 viewers |
| Carrier-grade NAT on mobile networks | Cameras fail to connect | TURN over TLS on 443, tested on 2+ Latvian/UK carriers |
| Phone overheating in sun or long sessions | Throttling, dropped frames | Temperature telemetry, auto quality step-down, 720p default |
| Lost keys | Recordings unrecoverable | Offline team recovery key, tested restore procedure |
| iOS app distribution | Can't install on team iPhones | Apple Developer account before the iOS spike |

## Sources

- [LiveKit encryption overview](https://docs.livekit.io/transport/encryption.md)
- [LiveKit Meet example: recording unsupported with E2EE](https://docsearch.algolia.com/mcp/docs/repo/livekit-examples/meet)
- [LiveKit Python rtc E2EE module](https://docs.livekit.io/reference/python/livekit/rtc/e2ee.html)
- [Apple forums: camera use in background](https://developer.apple.com/forums/thread/61406)
- [Stream docs: iOS multitasking camera entitlement](https://getstream.io/video/docs/ios/advanced/background-modes/)
- [Android 14 foreground service types](https://developer.android.com/about/versions/14/changes/fgs-types-required)
- [Dynamsoft: web camera focus control support](https://www.dynamsoft.com/codepool/camera-focus-control-on-web.html)
- [WebKit bug 280970: iOS torch state](https://bugs.webkit.org/show_bug.cgi?id=280970)
