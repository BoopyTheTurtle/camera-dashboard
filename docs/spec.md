# Camera Sensor Dashboard — Spec

Nov 8, 2026 · @Hal · revised Nov 12, 2026

> **Revision note.** The design review of November 12, 2026 changed this file: device keys
> now need approval from a trusted device, each camera encrypts with its own key, recording
> runs through one pipeline, and the browser camera comes before the native app. ADRs
> 0002 and 0005–0007 record the reasons; all four are accepted. The
> [original Claude Docs document](https://claude.ai/artifact/GVn9hBCXnjmWMZPvYWLmkQ)
> predates these changes.

## Overview and goals

A self-hosted, end-to-end encrypted system that streams sub-second video and audio from 5–10 iPhone and Android phones on mobile data into one dashboard for a small team, with encrypted recording and remote camera control. It is built on FOSS: LiveKit as the media server, a Python control plane, and thin TypeScript clients.

- **Primary use:** events and field operations, phones on power, cellular uplink (3G/4G/5G)
- **Viewers:** small team with equal access, on PC browser or phone
- **Security bar:** the server never holds plaintext video, audio, or keys; the security model states the limits of that promise
- **Out of scope for v1:** talkback audio to phones, public or client viewers, role-based permissions, a 2FA app, recording the live stream on a viewer device, the recorder bot

## Requirements

v1 must deliver every "Must" row; "Should" rows land before first field use.

| ID | Requirement | Priority |
| --- | --- | --- |
| F1 | 5–10 concurrent camera phones (iOS + Android), video + audio | Must |
| F2 | Glass-to-glass latency under 1 s on a decent 4G/5G link | Must |
| F3 | Dashboard grid view, focus/fullscreen on one feed, works on PC browser and phone | Must |
| F4 | Pair a phone as a camera once, by scanning a QR code shown on the dashboard; a paired camera rejoins later sessions without a new scan | Must |
| F5 | Remote control per camera: start/stop, flip, resolution, zoom, torch, focus | Must |
| F6 | Recording policy configurable per session: off, keep on the camera phone, upload to the server now, or upload later; viewers download and decrypt | Must |
| F7 | Phone records locally during signal loss and uploads the gap after reconnecting | Must |
| F8 | Phone keeps streaming for the whole session (no lock-screen interruption) | Must |
| F9 | Camera health on dashboard: battery, temperature, signal, bitrate, connection state | Should |
| F10 | Recording playback with a per-camera timeline that marks gaps and back-filled segments | Should |
| F11 | Browser camera: a phone joins as a camera from a browser tab, offering the controls its browser reports | Must |
| N1 | Media and data channels end-to-end encrypted from day one | Must |
| N2 | Recordings encrypted at rest; server stores only ciphertext | Must |
| N3 | Passkey login with one-time recovery codes as fallback | Must |
| N4 | Self-hostable with Docker Compose on one EU VPS; homelab as dev/test | Must |
| N5 | Modular codebase: swappable storage backends, versioned control protocol | Must |
| N6 | Simple enough for a non-technical operator to pair and run a camera in under 1 minute | Should |
| N7 | A device joins the team only when an already-trusted device approves its keys; the server alone cannot add one | Must |

## System architecture

Only phones and trusted team devices hold media keys; everything on the VPS handles ciphertext and metadata.

> Diagram (3 zones, 8 components) lives in the [source doc](https://claude.ai/artifact/GVn9hBCXnjmWMZPvYWLmkQ); it did not survive Markdown export.

LiveKit forwards encrypted media and camera-control messages between phones and the dashboard. FastAPI handles login, pairing, the signed device roster, and short-lived tokens. Server storage receives only files encrypted before upload.

Cameras publish simulcast layers. The dashboard subscribes to the low layer for every tile in the grid and to the full layer only for the focused feed; LiveKit's dynacast then pauses the layers nobody watches, which saves each camera's mobile data.

## Component choices (FOSS stack)

LiveKit is the backbone: an open-source WebRTC media server with built-in E2EE for media and data channels, SDKs for browser, React Native and Python, and its own TURN for networks that block direct UDP. Everything else is standard, well-maintained FOSS.

| Layer | Choice | License | Why |
| --- | --- | --- | --- |
| Media server (SFU) | [LiveKit server](https://github.com/livekit/livekit) | Apache-2.0 | Sub-second WebRTC, simulcast, embedded TURN, E2EE support |
| Backend API | FastAPI (Python) | MIT | Auth, pairing, roster storage, sessions, LiveKit token minting, recording index |
| LiveKit server SDK | `livekit-api` (Python) | Apache-2.0 | Mints short-lived room tokens with minimal grants |
| API client | TypeScript client generated from FastAPI's OpenAPI schema | — | One REST contract shared by Python and TypeScript |
| Passkeys | py\_webauthn | BSD-3 | WebAuthn registration and login |
| Database | PostgreSQL | PostgreSQL | Users, devices, roster, sessions, recording index |
| Recording storage | Local disk on the VPS, behind the storage interface; any S3-compatible bucket later | — | Holds encrypted recordings only |
| Resumable uploads | tus protocol (tusd server, tus clients) | MIT | Segment uploads that survive repeated drops |
| Device crypto | libsodium (libsodium.js in browsers, native binding in React Native) | ISC | XChaCha20-Poly1305 for files, sealed boxes to wrap keys, Ed25519 signatures |
| Reverse proxy + TLS | Caddy | Apache-2.0 | Automatic HTTPS, simple config |
| Dashboard | React + Vite + `livekit-client` | MIT / Apache-2.0 | Browser + phone dashboard (PWA) |
| Browser camera | A camera page in the same React app | MIT / Apache-2.0 | First camera client: no install, shares the dashboard's code |
| Native camera app | React Native (Expo dev build) + `@livekit/react-native` | MIT / Apache-2.0 | Later upgrade: full camera control, filming with the screen off |
| Deployment | Docker Compose | Apache-2.0 | Same stack on homelab and VPS |

LiveKit's own Egress recorder is not used: [it doesn't work with E2EE rooms](https://docsearch.algolia.com/mcp/docs/repo/livekit-examples/meet), because the server can't decrypt the media. The optional recorder bot (a Python participant that holds keys on a trusted machine) stays outside v1.

## Security model

The server routes and stores only ciphertext: media, control commands and recordings are encrypted on devices with keys the server never holds. [ADR 0002](adr/0002-e2ee-key-scheme.md) gives the full key scheme.

**Threat model**

The design protects content against:

- a passive compromise of the VPS: the hosting provider, a seized disk, or a bug in LiveKit or the API that leaks stored or forwarded data;
- an attacker on the network;
- a stolen camera phone, which exposes its own live stream for the current session and nothing else — it cannot decrypt the footage it buffered, nor any other camera's stream;
- a removed member or camera, from the moment of removal.

The design leaves these exposed:

- **Metadata.** The server sees who connected, when, from which IP, and at what bitrate. [LiveKit's E2EE covers media tracks and data channels, but not signaling or API calls](https://docs.livekit.io/transport/encryption.md).
- **An attacker who actively controls the server.** The server delivers the dashboard's code to browsers, so such an attacker can serve altered code that leaks keys. A strict Content Security Policy, no third-party scripts, and the signed roster narrow this; only an installed app or a separately hosted dashboard closes it. The native camera app ships its own code and is unaffected.
- **A compromised member device.** It holds real keys.

**Keys**

- Every member device and every camera generates two key pairs at enrolment: X25519 for receiving wrapped keys and Ed25519 for signing. Private keys never leave the device.
- The team keeps a **roster** of device public keys. A device already on the roster signs every change, and each device accepts a new roster only when a device it already trusts signed it. The server stores the roster but cannot forge one, so it cannot slip in a device of its own.
- **Each camera encrypts with its own media key.** The camera generates a fresh key per session and seals it to every member device on the roster. A stolen camera phone therefore holds no key to any other stream, and removing a camera forces no other device to change keys.
- A camera makes a new media key for each session and whenever a member leaves the roster, switching through LiveKit key indexes.

**Pairing and enrolment**

- The dashboard shows a QR code holding the server URL, a single-use pairing token (5-minute TTL), and a one-time pairing secret in the URL fragment. The secret never reaches the server.
- The camera generates its key pairs and returns the public keys with an authentication code computed from the pairing secret. The dashboard checks the code, then signs the camera onto the roster. The secret authenticates this one exchange; it is not a media key.
- A camera pairs once. In later sessions it proves its identity with its signing key and rejoins without a scan.
- A new member device joins the same way: an enrolled device approves it and signs it onto the roster.

**Access**

- Login: passkeys (WebAuthn), with one-time recovery codes as fallback. No password-only accounts.
- The backend mints short-lived LiveKit tokens with minimal grants: cameras can publish only, viewers can subscribe and send control messages.
- Camera credentials bind to the paired device and can be revoked from the dashboard.

**Control commands**

- Viewers sign each command with their Ed25519 key. Each command names its session and carries a sequence number, so a camera rejects a forged command, a replayed one, and one captured in an earlier session.

**Recordings**

- The camera encrypts each segment with a fresh key (XChaCha20-Poly1305), seals that key to every member device and to the team recovery key, and then discards it. The camera cannot decrypt its own footage afterwards.
- A team recovery key is generated once and stored offline (printed or in a password manager). Losing every key means losing every recording, by design.

**Server hardening**

- Only 443/TCP plus LiveKit's UDP media range open; UDP is the primary media path, with TURN over TLS on 443 as the fallback for strict mobile networks.
- Unattended security updates, SSH keys only, an intrusion-blocking agent (e.g. CrowdSec), secrets outside the repo.

## Phone platform constraints

The camera starts as a browser page and gains a native app later ([ADR 0006](adr/0006-browser-camera-first.md)). A browser tab already scans the pairing code, encrypts, and streams with the dashboard's own code, so the whole system runs end to end before any native work. The native app then removes the browser's limits: partial camera control on iPhones, and streaming that stops when the tab leaves the foreground.

| Capability | Browser camera | iPhone (native app) | Android (native app) |
| --- | --- | --- | --- |
| Keep streaming | Screen Wake Lock; stops if the tab is left | App stays in foreground, auto-lock disabled, screen dimmed | Camera + microphone foreground service, works with screen off |
| Film on lock screen | No | Not possible | Yes |
| Zoom / torch / focus | Chrome on Android: yes. iOS Safari: torch only reliable, no focus | Full via native camera APIs | Full via native camera APIs |
| Distribution | URL | TestFlight or ad hoc (paid Apple Developer account) | Signed APK sideload |

- **Browser camera:** [focus control via web APIs exists on Chrome for Android but not iOS Safari](https://www.dynamsoft.com/codepool/camera-focus-control-on-web.html). The camera reports the controls its browser supports, and the dashboard shows only those. On iPhones, Guided Access keeps the tab in the foreground.
- **iOS native:** [Apple's policy blocks third-party camera use in the background](https://developer.apple.com/forums/thread/61406). The [multitasking camera entitlement](https://getstream.io/video/docs/ios/advanced/background-modes/) has to be requested from Apple for call-style apps and isn't something to plan around. TestFlight builds expire after 90 days, so the app needs a regular rebuild.
- **Android native:** a [camera foreground service must be started while the app is in the foreground](https://developer.android.com/about/versions/14/changes/fgs-types-required) and shows a persistent notification. Start it when the user taps "Go live".
- **Thermals:** default to 720p30 with adaptive bitrate. Continuous encoding heats phones, so surface temperature on the dashboard and step quality down automatically.
- **Mobile data:** at about 2 Mbps a camera uses roughly 1 GB per hour for the live stream. Uploading recordings over the same link roughly doubles that, which is why the recording policy can defer uploads.

## Recording and offline gap buffering

The camera is the only recorder ([ADR 0005](adr/0005-record-on-the-camera.md)). It holds the original footage, before network loss and re-encoding degrade it, and it must record locally anyway to bridge signal gaps. One pipeline therefore serves recording on the phone, recording on the server, and gap filling.

1. While a session records, the camera writes short segments (about 10 s each) to local storage and encrypts each one as it closes.
2. The session's recording policy decides what happens next:

   | Policy | Behaviour |
   | --- | --- |
   | Off | No segments are written |
   | Keep on phone | Segments stay on the camera, encrypted, until someone collects them |
   | Upload now | Segments upload over tus during the session, capped so the live stream keeps its bandwidth |
   | Upload later | Segments wait for Wi-Fi or for the operator's go-ahead |

3. On signal loss the camera keeps recording. On reconnect, live streaming resumes first and the waiting segments upload behind it.
4. The dashboard timeline shows which segments have arrived, marks the gaps, and fills them in as uploads land.
5. A viewer downloads segments and decrypts them on their own device, for playback or to keep a copy.

Each camera measures its offset from the server's clock when it joins and stamps every segment in server time, so footage from several cameras lines up on one timeline.

Storage sits behind one `StorageBackend` interface; v1 writes to local disk on the VPS, and an S3-compatible bucket can replace it without touching the rest of the code. Retention is set per team in the dashboard; nothing is deleted automatically unless a retention rule says so.

## Repo structure and engineering practices

One private GitHub monorepo, organised by deployable unit, with shared contracts in their own packages so apps never import from each other.

```
camera-dashboard/
  apps/
    api/            FastAPI: auth, pairing, roster, sessions, tokens, recording index
    dashboard/      React + Vite PWA, including the browser camera page
    camera/         Expo React Native camera app (later phase)
  services/
    recorder/       Optional Python recorder bot (after v1)
  packages/
    protocol/       Versioned control-message schemas (JSON Schema -> generated types)
    crypto-ts/      Key wrapping, signing, and file encryption for dashboard and camera
  infra/
    compose/        docker-compose for dev (homelab) and prod (VPS)
    livekit/        livekit.yaml, TURN config
    caddy/          Caddyfile
  docs/
    adr/            Architecture Decision Records
    spec.md
```

- **Ports and adapters** in the API: domain logic in the core; LiveKit, Postgres and storage behind interfaces with swappable adapters.
- **Contract first** ([ADR 0007](adr/0007-two-contracts.md)): the REST API's contract is FastAPI's OpenAPI schema, from which the TypeScript client is generated; device-to-device control messages are JSON Schemas with generated types and a version field.
- **Quality gates in GitHub Actions:** ruff + mypy + pytest for Python; eslint + tsc + vitest for TypeScript; dependency and secret scanning; Dependabot.
- **Repo hygiene:** pull requests only, conventional commits, pre-commit hooks, no secrets in git (env files + sops). GitHub Free offers no branch protection for private repositories, so the pull-request rule rests on habit.
- **ADRs** for every major choice.

## Risks and verification spikes

The browser walking skeleton answers the network and encryption risks with real code; the native risks get throwaway spikes just before the native app.

| Risk | Impact | How it is answered |
| --- | --- | --- |
| Per-camera keys may not work across Chrome, Safari, and React Native | Fall back to one shared room key, distributed through the roster | Walking skeleton: mixed-browser E2EE room with per-participant keys |
| Carrier-grade NAT on mobile networks | Cameras fail to connect | Walking skeleton on 2+ Latvian/UK carriers; TURN over TLS on 443 as fallback |
| Latency over TURN/TLS exceeds 1 s on lossy links | F2 missed on strict networks | Measure UDP and TURN/TLS paths separately in the skeleton |
| A browser tab may not stream and record reliably for hours, above all on iOS Safari | Native app moves earlier | Two-hour soak test of the browser camera on one iPhone and one Android phone |
| Zoom/focus/torch and local recording while publishing, in React Native | Needs a native capture module in Swift and Kotlin | One spike before the native app: who owns the capture session |
| Phone overheating in sun or long sessions | Throttling, dropped frames | Temperature telemetry, auto quality step-down, 720p default |
| Lost keys | Recordings unrecoverable | Offline team recovery key, tested restore procedure |
| iOS app distribution | Can't install on team iPhones | Apple Developer account before the native phase |

## Sources

- [LiveKit encryption overview](https://docs.livekit.io/transport/encryption.md)
- [LiveKit Meet example: recording unsupported with E2EE](https://docsearch.algolia.com/mcp/docs/repo/livekit-examples/meet)
- [LiveKit Python rtc E2EE module](https://docs.livekit.io/reference/python/livekit/rtc/e2ee.html)
- [Apple forums: camera use in background](https://developer.apple.com/forums/thread/61406)
- [Stream docs: iOS multitasking camera entitlement](https://getstream.io/video/docs/ios/advanced/background-modes/)
- [Android 14 foreground service types](https://developer.android.com/about/versions/14/changes/fgs-types-required)
- [Dynamsoft: web camera focus control support](https://www.dynamsoft.com/codepool/camera-focus-control-on-web.html)
- [WebKit bug 280970: iOS torch state](https://bugs.webkit.org/show_bug.cgi?id=280970)
