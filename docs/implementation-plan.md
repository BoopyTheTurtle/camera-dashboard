# Camera Sensor Dashboard — Implementation plan

This plan turns [spec.md](spec.md) into an ordered build. The design review of November
12, 2026 reordered it: a browser camera now carries the system end to end before any
native work ([ADR 0006](adr/0006-browser-camera-first.md)). Each phase adds one vertical
slice that runs on real phones, and each ends with exit criteria checked on hardware, not
only in CI. Requirement IDs (F1–F11, N1–N7) refer to the spec's requirements table.

## How to read this plan

Sizes are rough, for one part-time developer working with Claude:

| Size | Effort |
| --- | --- |
| S | under a week |
| M | one to two weeks |
| L | two to four weeks |

Every task lands as its own pull request against `main`. A phase is done when its exit
criteria pass on the listed devices; a green CI run alone does not close a phase.

## Prerequisites

| Needed | Before | Why |
| --- | --- | --- |
| A small EU VPS and a domain | Phase 1 | Carrier tests need a publicly reachable LiveKit with TURN on 443; Caddy needs public DNS for certificates. The same VPS later becomes production. `infra/vps/README.md` gives the server choice and the setup steps |
| SIM cards on two carriers (Latvian and UK) | Phase 1 | Carrier-grade NAT differs by network |
| One iPhone and one Android phone; five phones for Phase 3 | Phase 1 | Every exit criterion runs on real devices |
| Homelab machine running Docker | Phase 2 | Development stack |
| Apple Developer Program membership | Phase 6 | Dev builds and TestFlight; approval can take days, so enrol during Phase 5 |

## Phase 0 — Foundations (S)

**Goal:** a repository where every later task lands as a pull request that CI checks.

1. Monorepo skeleton matching the spec's layout. *(Done.)*
2. Python tooling as a uv workspace: ruff, mypy (strict), and pytest. *(Done.)*
3. TypeScript tooling as npm workspaces: eslint, tsc, and vitest. *(Done.)*
4. GitHub Actions CI for both stacks, plus gitleaks secret scanning. *(Done.)*
5. Dependabot, pre-commit hooks, and a pull request template. *(Done.)*
6. ADRs 0001–0004: LiveKit, the E2EE key scheme, React Native over Flutter, and
   monorepo tooling. *(Done.)*
7. Create the private GitHub repository and push. *(Done. `main` stays unprotected:
   GitHub Free offers no branch protection for private repositories.)*
8. `packages/protocol`: JSON Schema for the version 1 control-message envelope, code
   generation to TypeScript and Python types, and a CI check that fails when generated
   code is stale. *(Done.)*
9. Add a session ID to the control envelope, with fixtures, and regenerate. A command
   signed in one session must fail in another (ADR 0002, decision 7). *(Done. The schema
   carries the field; the receiver's check arrives in Phase 4.)*

**Exit criteria:** a fresh clone runs `uv sync --all-packages` and `npm install`, then
passes every check locally with one command per stack; a pull request shows green CI.

## Phase 1 — Walking skeleton in the browser (M)

**Goal:** phone browsers stream encrypted video through the VPS into the dashboard, and
the network and encryption risks have measured answers.

This is production code, built thin, with two shortcuts that later phases remove. Both are
marked dev-only in the code.

1. `infra/`: a minimal compose stack on the VPS — LiveKit, Caddy, and the API — with
   TURN over TLS on 443. *(Done and running on the VPS since November 13, 2026. One check,
   TURN relaying, remains; `infra/compose/README.md` lists it.)*
2. API: one endpoint that mints LiveKit tokens. **Shortcut:** a static access token from
   the environment guards it; Phase 2 replaces it with accounts. *(Done: `POST
   /dev/tokens`, tested against a live LiveKit in the smoke test.)*
3. Browser camera page: publish 720p30 video and audio with simulcast and adaptive
   bitrate, encrypted with a per-participant key. *(Done, with the camera's half of the
   task 5 shortcut. Browser tests confirm the server sees encrypted, simulcast tracks;
   proof that a viewer decrypts them comes with task 4.)*
4. Dashboard: join the room, decrypt, show the grid, and focus one feed; subscribe to the
   low layer in the grid and the full layer on focus. *(Done. Browser tests show a viewer
   with the right passphrase decoding video and one with the wrong passphrase decoding
   none.)*
5. **Shortcut:** every participant derives its key from a development passphrase and its
   identity. Phase 3 replaces this with sealed per-camera keys. *(Done, in tasks 3 and 4.)*
6. Measure and report in `docs/field-tests/`:
   - glass-to-glass latency on the UDP path and on the TURN/TLS path, by filming a
     millisecond clock and photographing it beside the dashboard tile;
   - connection success on each carrier;
   - per-participant E2EE across Chrome on Android, Safari on iOS, and desktop Chrome,
     Firefox, and Safari.

**Requirements:** F1, F2, F3, N1 (first pass), F11.

**Exit criteria:** three phone browsers on mobile data, across two carriers, stream into
the dashboard on a PC and on a phone with no black tiles; measured latency stays under
1 s on the UDP path; a packet capture on the VPS shows only ciphertext; the report records
whether per-camera keys work everywhere, and ADR 0002 is updated if they do not.

## Phase 2 — Accounts, device keys, and the roster (L)

**Goal:** members log in with passkeys, and a device joins the team only when a trusted
device approves it.

1. Compose: add Postgres; split into a base file plus `dev` (homelab) and `prod` (VPS)
   overlays. Alembic handles migrations.
2. API structure as ports and adapters: domain logic in `domain/`, interfaces in
   `ports/`, and Postgres and LiveKit implementations in `adapters/`.
3. Authentication: passkey registration and login (py_webauthn); one-time recovery codes;
   httpOnly `SameSite=Strict` session cookies; rate limits on every auth route. This
   removes the Phase 1 access token.
4. Invitations and bootstrap: a CLI command creates the first invite; members invite
   others. All members have equal access.
5. Generated TypeScript API client from the OpenAPI schema, with a CI check for stale
   output ([ADR 0007](adr/0007-two-contracts.md)).
6. `packages/crypto-ts`: key pairs, sealed boxes, signatures, and roster signing and
   verification, tested against fixed vectors.
7. Enrolment and roster: the device that creates the team signs roster version 1; an
   enrolled device approves each newcomer by QR code and signs it on. Decide here how a
   device with no camera enrols, and where browsers keep private keys; record each choice
   in a new ADR.
8. Dashboard shell: login, enrolment, a roster view that shows the version, and an
   installable PWA with a strict Content Security Policy.

Passkeys need a secure context. A PC browser on `localhost` qualifies; phones on the
homelab need real HTTPS, so give the homelab a subdomain and let Caddy obtain a
certificate through a DNS-01 challenge.

**Requirements:** N3, N7, N4 (development half), N5 (adapter structure).

**Exit criteria:** two members log in with passkeys, one on a PC and one on a phone; a
recovery code works once the passkey is removed; a second device joins only after the
first approves it; both devices reject a roster entry inserted directly into the database.

## Phase 3 — Paired cameras and per-camera keys (L)

**Goal:** phones pair once by QR code and stream under the real key scheme.

1. Sessions in the API: create and end a session; store sealed key blobs; mint
   short-lived LiveKit tokens with minimal grants (cameras publish only; viewers subscribe
   and send data).
2. Camera pairing: single-use pairing token with a 5-minute TTL, a one-time pairing
   secret in the URL fragment, key pairs generated on the phone, and the dashboard signing
   the camera onto the roster.
3. Camera identity: a paired camera signs a challenge to rejoin later sessions without a
   scan; the dashboard can revoke it.
4. Per-camera keys: the camera page generates a media key per session and seals it to
   every member device; the dashboard unseals and decrypts. This removes the Phase 1
   passphrase.
5. Key rotation when a member device leaves the roster.
6. One Playwright test drives login and the grid view against the compose stack.

**Requirements:** F1, F2, F3, F4, F11, N1.

**Exit criteria:** five phone browsers on mobile data, each paired by QR code, stream
into the dashboard; all five rejoin a second session with no scan; latency stays under
1 s; a revoked camera fails to join; a packet capture shows only ciphertext. Run this as a
short field check away from the desk.

## Phase 4 — Remote control (M)

**Goal:** the dashboard controls each camera, and cameras run a full session.

1. Protocol version 1 payloads: start and stop, flip, resolution, zoom, torch, and focus;
   acknowledgements and errors; a capability report in which each camera lists the
   controls it supports.
2. Signed commands: the viewer signs each command and adds the session ID and a sequence
   number; the camera rejects bad signatures, replays, and commands from another session.
   `packages/protocol/README.md` lists the five receiver rules.
3. The browser camera applies commands, offering zoom, torch, and focus where the browser
   reports them.
4. Uninterrupted streaming in the browser (F8): Screen Wake Lock, automatic rejoin after a
   drop, and a short operator guide for Guided Access (iOS) and screen pinning (Android).
5. Per-feed control panel in the dashboard; controls a camera lacks stay hidden.

**Requirements:** F5 (iPhones gain zoom and focus in Phase 6), F8 (tab in the
foreground), N5 (versioned protocol).

**Exit criteria:** every control a browser reports works on one iPhone and one Android
phone, from both a PC and a phone dashboard; a replayed command fails, and so does a
command from another session; a two-hour session on mains power streams without
interruption on both phones.

## Phase 5 — Recording pipeline (L)

**Goal:** sessions record through one pipeline, signal loss costs no footage, and the
server stores only ciphertext ([ADR 0005](adr/0005-record-on-the-camera.md)).

1. Server side: tusd writing to local disk behind a `StorageBackend` port; a recording
   index in Postgres that holds metadata only.
2. Segment recorder in the browser camera: segments of about 10 s written to browser
   storage, stamped in server time from a clock offset measured at join.
3. Encryption: a fresh XChaCha20-Poly1305 key per segment, sealed to every member device
   and to the team recovery key, then discarded.
4. Recording policies per session: off, keep on phone, upload now, and upload later.
   Uploads run behind the live stream, capped so it keeps its bandwidth.
5. Gaps: the camera keeps recording through a disconnect and uploads the waiting segments
   after the live stream resumes.
6. Team recovery key: generate once, guide the user through storing it offline, and
   document a restore procedure.
7. Dashboard: download and decrypt for playback, with a per-camera timeline that marks
   gaps and back-filled segments (F10).

**Requirements:** F6, F7, F10, N2, N5 (swappable storage).

**Exit criteria:** a session records under each policy; every stored object fails to
decode without a key; in a field test a camera loses signal for five minutes (airplane
mode), the timeline fills the gap after reconnecting, and live bitrate stays within 20% of
its earlier level during the upload; a restore using only the recovery key plays a
recording; a two-hour recording completes with no lost segment on one iPhone and one
Android phone.

## Phase 6 — Native camera app (L)

**Goal:** phones get full camera control and Android films with the screen off.

1. **Decision gate.** Review how the browser camera performed in the field, and confirm
   which platforms need the native app.
2. **Spike** in `spikes/native-capture`, on one iPhone and one Android phone: change zoom,
   torch, and focus, and write local segments, while publishing to LiveKit for 30 minutes.
   The spike settles who owns the capture session. If the WebRTC library's capturer blocks
   either task, the app gets a small native capture module in Swift and Kotlin that feeds
   both WebRTC and the segment recorder. Report in `docs/spikes/`.
3. Expo dev build: pairing, key handling through `packages/crypto-ts` with a native
   libsodium binding, and publishing.
4. Full F5 controls through the approach the spike chose.
5. Uninterrupted streaming: on iOS, disable the idle timer and dim the screen; on Android,
   start a camera and microphone foreground service when the operator taps **Go live**.
6. Native segment recorder feeding the Phase 5 pipeline.
7. Distribution: TestFlight for iPhones and a signed APK for Android.

**Requirements:** F5 (complete), F8 (complete).

**Exit criteria:** every F5 control works on one iPhone and one Android phone; the Android
phone streams for two hours with its screen off; native and browser cameras share one
session; segments from the native app upload and play back.

## Phase 7 — Health, thermals, and ease of use (M)

**Goal:** operators see camera health, and a non-technical person can run a camera.

1. Telemetry over the data channel: battery, thermal state, signal, bitrate, and
   connection state (F9).
2. Automatic quality step-down when a phone reports thermal pressure.
3. Automatic join: a paired camera that opens the app enters the active session with one
   tap.
4. Retention rules per team; nothing is deleted without a rule.
5. Ease-of-use pass for N6, tested with a non-technical person.

**Requirements:** F9, N6.

**Exit criteria:** a first-time, non-technical tester pairs a phone and goes live unaided
in under one minute; the dashboard shows health for every camera.

## Phase 8 — Production and field trial (M)

**Goal:** v1 runs on the EU VPS and survives a real event.

1. VPS hardening: only 443/TCP and LiveKit's UDP range open; unattended security updates;
   SSH keys only; CrowdSec; secrets encrypted with sops.
2. Production compose overlay and Caddy TLS.
3. Encrypted Postgres backups and a tested restore.
4. Light monitoring: uptime checks and LiveKit's metrics.
5. Runbook in `docs/runbook.md`: deploy, roll back, rotate keys, and restore.
6. Field trial at an event with five to ten phones.

**Requirements:** N4 (production half); every Must, verified in the field.

**Exit criteria:** the field trial meets every Must requirement; the restore drill
passes; the runbook covers each step the operator took during the trial.

## Requirement traceability

| ID | Phase | ID | Phase |
| --- | --- | --- | --- |
| F1 | 1, 3 | N1 | 1, 3 |
| F2 | 1, 3 | N2 | 5 |
| F3 | 1, 3 | N3 | 2 |
| F4 | 3 | N4 | 2, 8 |
| F5 | 4, 6 | N5 | 2, 4, 5 |
| F6 | 5 | N6 | 7 |
| F7 | 5 | N7 | 2 |
| F8 | 4, 6 | | |
| F9 | 7 | | |
| F10 | 5 | | |
| F11 | 1, 3 | | |

## Testing strategy

Automated tests guard the code; device checklists guard the phones, which CI cannot hold.

- **Unit:** domain logic, crypto round trips against fixed test vectors, roster
  verification, and protocol validation, on every pull request.
- **Contract:** generated protocol types and the generated API client must match their
  schemas; a camera rejects a protocol version it does not support with a clear error.
- **Integration:** API tests against a real Postgres service container in CI; token
  grant tests per role (camera, viewer).
- **End to end:** Playwright against the compose stack from Phase 3 onward.
- **Devices:** a written checklist per release, run on one iPhone and one Android phone.
- **Field:** a scripted checklist for every field test, results filed in `docs/field-tests/`.

## Working practices

- One pull request per task; conventional commit messages; never push to `main` directly.
- A new ADR whenever a phase changes a design decision.
- Spike code stays in `spikes/` and never merges into `apps/`, `packages/`, or
  `services/`. The Phase 1 skeleton is production code, not a spike.
- Dev-only shortcuts carry a comment naming the phase that removes them.
- Secrets never enter git: `.env` files locally, sops-encrypted files for deployment.

## Open questions

1. **VPS provider and domain.** Needed before Phase 1.
2. **Devices without a camera.** A desktop PC cannot scan a QR code; Phase 2 must choose
   between scanning the other way and a typed code backed by a PAKE.
3. **Browser key storage.** IndexedDB or non-extractable WebCrypto keys; decide in
   Phase 2.
4. **Python protocol models.** Nothing in v1 imports them (ADR 0007). Keep them for the
   recorder bot or remove them.
5. **The Claude Docs original of the spec.** It predates the design review. Either bring
   it up to date or retire it in favour of `docs/spec.md`.
