# Camera Sensor Dashboard — Implementation plan

This plan turns [spec.md](spec.md) into an ordered build. Risk sets the order: throwaway
spikes on real phones come first, because three of them could change the design. After the
spikes, each phase adds one vertical slice that runs end to end on real phones, and each
ends with exit criteria checked on hardware, not only in CI. Requirement IDs (F1–F10,
N1–N6) refer to the spec's requirements table.

## How to read this plan

Sizes are rough, for one part-time developer working with Claude:

| Size | Effort |
| --- | --- |
| S | under a week |
| M | one to two weeks |
| L | two to four weeks |

Every task lands as its own pull request against a protected `main`. A phase is done when
its exit criteria pass on the listed devices; a green CI run alone does not close a phase.

## Prerequisites

Gather these before Phase 1. The spikes stall without them.

- **Apple Developer Program membership.** A physical iPhone needs it to run an Expo dev
  build, and TestFlight needs it later. Enrol first; approval can take days.
- **Test phones:** at least one iPhone and one Android phone for Spikes 1 and 2; three
  cameras and two viewers for Spike 3.
- **SIM cards** on at least two carriers (Latvian and UK) for Spike 4.
- **A small EU VPS and a domain.** Spike 4 needs a publicly reachable LiveKit with TURN on
  443, and Caddy needs public DNS to issue certificates. The same VPS later becomes
  production.
- **Homelab machine** running Docker for the development stack.

## Phase 0 — Foundations (S)

**Goal:** a repository where every later task lands as a pull request that CI checks.

1. Monorepo skeleton matching the spec's layout. *(Done in the initial scaffold.)*
2. Python tooling as a uv workspace: ruff, mypy (strict), and pytest. *(Done.)*
3. TypeScript tooling as npm workspaces: eslint, tsc, and vitest. *(Done.)*
4. GitHub Actions CI for both stacks, plus gitleaks secret scanning. *(Done.)*
5. Dependabot, pre-commit hooks, and a pull request template. *(Done.)*
6. ADRs 0001–0004: LiveKit, the E2EE key scheme, React Native over Flutter, and
   monorepo tooling. *(Done.)*
7. Create the private GitHub repository, push, and protect `main`: pull requests only,
   CI required. *(Repository created and CI green. Protection is blocked: GitHub Free
   offers no branch protection or rulesets on private repositories. Upgrade to GitHub Pro
   to enable it.)*
8. `packages/protocol`: JSON Schema for the version 1 control-message envelope, code
   generation to TypeScript and Python types, and a CI check that fails when generated
   code is stale. *(Done.)*

**Exit criteria:** a fresh clone runs `uv sync --all-packages` and `npm install`, then
passes every check locally with one command per stack; a pull request shows green CI.

## Phase 1 — Verification spikes (M)

**Goal:** answer the spec's open risks on real phones before writing production code.

Spike code lives under `spikes/`, stays outside CI, and never moves into `apps/`. Each
spike ends in a short report in `docs/spikes/` that records the result, the measurements,
and the decision taken.

| Spike | Question | Pass | Fallback if it fails |
| --- | --- | --- | --- |
| S1 Camera control | Can a React Native app change zoom, torch, and focus while publishing to LiveKit? | All three work on one iPhone and one Android phone | Small native module per platform (Swift and Kotlin); Phase 4 grows by about M |
| S2 Stream and record | Can one camera stream and write local ~10 s segments for 30 minutes at once? | 30 minutes, no dropped stream, segments playable; screen stays on (iOS) or streams with screen off (Android) | Record encoded frames from the WebRTC pipeline; Phase 6 grows by about L |
| S3 E2EE interop | Do React Native, Chrome, and Safari decrypt each other's E2EE media? | Three cameras and two viewers, no black tiles | Pin SDK versions; restrict viewers to tested browsers |
| S4 Carrier networks | Do cameras on mobile data connect, and does latency meet F2? | Connects on two or more carriers through TURN over TLS on 443; glass-to-glass under 1 s on good 4G/5G | Tune TURN and codec settings; revisit F2 with data |

Measure glass-to-glass latency in S4 by filming a millisecond clock with a camera phone
and photographing the clock beside the dashboard tile.

**Exit criteria:** four spike reports exist, each records a decision, and any changed
design decision has an updated ADR.

## Phase 2 — Server stack and accounts (L)

**Goal:** team members log in with passkeys on the homelab stack.

1. `infra/compose`: Postgres, LiveKit, Caddy, Garage, tusd, and the API, with a base file
   plus `dev` (homelab) and `prod` (VPS) overlays.
2. API structure as ports and adapters: domain logic in `domain/`, interfaces in
   `ports/`, and Postgres, LiveKit, and storage implementations in `adapters/`. Alembic
   handles migrations.
3. Authentication: passkey registration and login (py_webauthn); TOTP and one-time
   recovery codes as fallback (pyotp); httpOnly `SameSite=Strict` session cookies; rate
   limits on every auth route.
4. Invitations and bootstrap: a CLI command creates the first invite; members invite
   others. All members have equal access (no roles in v1).
5. Device enrolment: each member's device generates an X25519 key pair for key wrapping
   and an Ed25519 key pair for signing control commands; only the public keys reach the
   server.
6. Dashboard shell: login, enrolment, and an installable PWA.

Passkeys need a secure context. A PC browser on `localhost` qualifies; phones on the
homelab need real HTTPS, so give the homelab a subdomain and let Caddy obtain a
certificate through a DNS-01 challenge.

**Requirements:** N3, N4 (development half), N5 (adapter structure).

**Exit criteria:** two members log in with passkeys, one on a PC and one on a phone,
against the homelab stack; a recovery code and a TOTP code each work once the passkey is
removed.

## Phase 3 — Live video path (L)

**Goal:** the first end-to-end slice — phones stream encrypted video into the dashboard.

1. `packages/crypto-ts`: room key generation, wrapping a room key to each X25519 public
   key with libsodium, unwrapping, and key IDs. Round-trip tests run against fixed test
   vectors shared with the Python side.
2. Sessions in the API: create and end a session; store wrapped room keys; mint
   short-lived LiveKit tokens with minimal grants (cameras publish only; viewers
   subscribe and send data).
3. QR pairing: single-use pairing token with a 5-minute TTL, room key in the URL
   fragment, camera key pair generated at pairing, camera token bound to the device, and
   revocation from the dashboard.
4. Camera app (Expo dev build): scan the QR code, join the E2EE room, and publish 720p30
   video and audio with adaptive bitrate.
5. Dashboard: grid view, focus and full-screen on one feed, and a layout that works on a
   phone.
6. A new room key for every session.

**Requirements:** F1, F2, F3, F4, N1.

**Exit criteria:** five phones on mobile data stream into the dashboard with E2EE on;
measured latency stays under 1 s; a packet capture on the server shows only ciphertext;
one Playwright test drives login and the grid view against the compose stack.

## Phase 4 — Remote control and uninterrupted streaming (M)

**Goal:** the dashboard controls each camera, and cameras run a full session.

1. Protocol version 1 messages: start and stop, flip, resolution, zoom, torch, and focus;
   acknowledgements and errors; a capability report in which each camera advertises the
   controls it supports.
2. Signed commands: the viewer signs each command with its Ed25519 key and adds a
   sequence number; the camera rejects bad signatures and replayed sequence numbers.
3. Camera app applies commands through the approach Spike 1 chose.
4. Uninterrupted streaming (F8): on iOS, disable the idle timer and dim the screen; on
   Android, start a camera and microphone foreground service when the operator taps
   **Go live**. A short guide covers iOS Guided Access.
5. Per-feed control panel in the dashboard; controls a camera lacks stay hidden.

**Requirements:** F5, F8, N5 (versioned protocol).

**Exit criteria:** every F5 control works on one iPhone and one Android phone from both a
PC and a phone dashboard; a replayed command fails; a two-hour session on mains power
streams without interruption.

## Phase 5 — Recording targets (L)

**Goal:** each session records to any mix of targets, and the server stores only
ciphertext.

1. A `StorageBackend` port with three adapters: viewer device (browser `MediaRecorder` on
   decrypted tracks), camera phone, and server bucket (tus upload through tusd to
   Garage).
2. File encryption: XChaCha20-Poly1305 secretstream per segment; a per-file key wrapped to
   every team key and to the team recovery key.
3. Recording index in Postgres: metadata only.
4. Session settings choose the targets (F6).
5. Team recovery key: generate once, guide the user through storing it offline, and
   document a restore procedure.

**Requirements:** F6, N2, N5 (swappable storage).

**Exit criteria:** one session records to all three targets at once; every object in the
bucket fails to decode without a key; a restore using only the recovery key plays a
recording.

## Phase 6 — Gap buffering and playback (L)

**Goal:** signal loss costs no footage.

1. Camera keeps a rolling buffer of ~10 s local segments; the operator sets its length.
2. On disconnect the camera marks the gap start and keeps recording.
3. On reconnect, live streaming resumes first; a background tus upload then sends the gap
   segments, capped so the live stream keeps its bandwidth.
4. Segments align by device clock plus server timestamps.
5. Dashboard playback with a per-camera timeline that marks gaps and back-filled
   segments (F10).

**Requirements:** F7, F10.

**Exit criteria:** in a field test, a camera loses signal for five minutes mid-session
(airplane mode); after reconnecting, the timeline fills the gap; live bitrate stays within
20% of its pre-gap level during the upload.

## Phase 7 — Health, thermals, and ease of use (M)

**Goal:** operators see camera health, and a non-technical person can run a camera.

1. Telemetry over the data channel: battery, thermal state, signal, bitrate, and
   connection state (F9).
2. Automatic quality step-down when a phone reports thermal pressure.
3. Room key rotation, through LiveKit key indexes, whenever a member or camera is removed.
4. Retention rules per team; nothing is deleted without a rule.
5. Browser camera mode for ad-hoc use, showing only the controls the device reports.
6. Ease-of-use pass for N6, tested with a non-technical person.

**Requirements:** F9, N6.

**Exit criteria:** a first-time, non-technical tester pairs a phone and goes live unaided
in under one minute; the dashboard shows health for every camera; removing a camera
locks it out of the next key.

## Phase 8 — Production and field trial (M)

**Goal:** v1 runs on the EU VPS and survives a real event.

1. VPS hardening: only 443/TCP and LiveKit's UDP range open; unattended security updates;
   SSH keys only; CrowdSec; secrets encrypted with sops.
2. Production compose overlay, Caddy TLS, and TURN over TLS on 443.
3. Encrypted Postgres backups and a tested restore.
4. Distribution: TestFlight for iPhones and a signed APK for Android.
5. Light monitoring: uptime checks and LiveKit's metrics.
6. Runbook in `docs/runbook.md`: deploy, roll back, rotate keys, and restore.
7. Field trial at an event with five to ten phones.

**Requirements:** N4 (production half); every Must, verified in the field.

**Exit criteria:** the field trial meets every Must requirement; the restore drill
passes; the runbook covers each step the operator took during the trial.

## Requirement traceability

| ID | Phase | ID | Phase |
| --- | --- | --- | --- |
| F1 | 1, 3 | N1 | 1, 3 |
| F2 | 1, 3 | N2 | 5 |
| F3 | 3 | N3 | 2 |
| F4 | 3 | N4 | 2, 8 |
| F5 | 1, 4 | N5 | 2, 4, 5 |
| F6 | 5 | N6 | 7 |
| F7 | 1, 6 | | |
| F8 | 1, 4 | | |
| F9 | 7 | | |
| F10 | 6 | | |

## Testing strategy

Automated tests guard the code; device checklists guard the phones, which CI cannot hold.

- **Unit:** domain logic, crypto round trips against shared test vectors, and protocol
  validation, on every pull request.
- **Contract:** generated protocol types must match the schemas; a camera rejects a
  protocol version it does not support with a clear error.
- **Integration:** API tests against a real Postgres service container in CI; token
  grant tests per role (camera, viewer).
- **End to end:** Playwright against the compose stack from Phase 3 onward.
- **Devices:** a written checklist per release, run on one iPhone and one Android phone.
- **Field:** a scripted checklist for every field test, results filed in `docs/field-tests/`.

## Working practices

- One pull request per task; conventional commit messages; `main` protected.
- A new ADR whenever a phase changes a design decision.
- Spike code never merges into `apps/`, `packages/`, or `services/`.
- Secrets never enter git: `.env` files locally, sops-encrypted files for deployment.

## Open questions

1. **Signing keys.** The spec signs control commands but lists only X25519 keys. This plan
   adds an Ed25519 signing key pair per device (Phase 2). Confirm in ADR 0002.
2. **VPS provider and domain.** Needed before Spike 4.
3. **Browser camera mode.** The spec mentions it, but the requirements table omits it.
   This plan schedules it as optional in Phase 7.
4. **Recorder bot.** Optional in the spec; no phase includes it. Add it after v1 if the
   homelab should record sessions on its own.
