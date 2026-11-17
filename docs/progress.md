# Progress log

Newest entry first. Each entry records what changed, what is decided, and where to resume.

## 2026-11-17 — Edge vision: a spec, three phones benchmarked, a first stream under load

A side study began today: can a camera phone run hazard-detection models on its own
frames while it streams? Phase 1 itself did not move.

**Done**

- Drafted the feasibility spec, `docs/edge-vision-spec.md` (pull request 20). It covers
  falls, fire and smoke, intrusion, and weapons, detected in the browser camera page, and
  it confines all study code to `spikes/edge-vision/` so that deleting the folder and
  the spec removes the study.
- Built the benchmark page, study step 1 (pull request 21), and measured three phones
  with no stream running. Results sit in `spikes/edge-vision/results/`. Best path per
  phone, in inferences per second against a target of 2:

  | Phone | Pose (BlazePose Lite) | Detection (EfficientDet-Lite0) |
  | --- | --- | --- |
  | iPhone 13 Pro, Safari | 37 on WebGL | 18 on WebGL |
  | Pixel 9a, GrapheneOS, JIT on | 26 on WebGL | 10 on WASM |
  | Poco F1, Chrome | 12 on WebGL | 8 on WebGL |

- Learned how each browser treats the GPU. GrapheneOS's browser and Chrome on the Poco
  both expose WebGPU and hand out no adapter. WebGL works on all three phones, and
  MediaPipe's GPU path uses it. On GrapheneOS, WebAssembly runs 35 times slower until
  JavaScript JIT is enabled for the site; WebGL is unaffected.
- Built the under-load page, study step 2 (pull request 22). It publishes an encrypted
  720p simulcast stream to the real stack with the camera page's settings, runs the models
  on the same frames, and scores each ten seconds.
- Ran it twice against the VPS. The publish path works: token, connection, encryption,
  camera. Neither run counts. In the first nobody watched, so LiveKit paused the video;
  in the second the viewer left the camera in the grid, so the phone sent only the 180p
  layer. In both, pose held 5 inferences per second at about 53 ms for seven minutes
  with no slowdown.

**Decided**

- Step 1 passes on all three phones. MediaPipe on WebGL is the path; ONNX Runtime and
  WebGPU are not needed for pose or detection.
- An under-load run is valid only while a viewer shows the camera at full size, which
  makes the phone encode the 720p layer. The page now marks other windows invalid.
- A GrapheneOS camera phone needs JIT enabled for the site, once, for the WASM path.
  The WebGL path needs nothing.
- Hazards that need a custom detector (fire, weapons) will take a permissive detector
  fine-tuned on a PC; no trustworthy pretrained one turned up.

**Open**

- No valid under-load run exists, so the study's deciding question is unanswered.
- The under-load page's tolerances (720p in 95% of windows, CPU-limited in at most 5%)
  are a first reading of "holds 720p30"; the spec gives none.
- The Poco slowed 1.78 times within 20 seconds in step 1. It is the phone most likely to
  fail 30 minutes under load.
- On the iPhone, Safari reloaded the page when the ONNX Runtime rows ran. Memory is the
  suspect, untested. It matters only if YOLOX is needed.
- Results do not name their phone, and the Pixel and the Poco report identical browser
  details. The pages need a device-name field. Which phone made today's two stream runs
  is unrecorded.
- The models run on the main thread. The spec's design puts them in a worker.
- Not built: LiteRT.js, MoveNet MultiPose, D-FINE-N, RF-DETR Nano, a float
  EfficientDet, the fall rule, the alert path, and the stills.
- Dataset licences (OmniFall, D-Fire) are unconfirmed, and iOS Safari's WebGPU support
  rests on what one phone reported.
- Pull requests 20, 21, and 22 are open and stacked in that order.
- Two dev servers may still run on this PC, on ports 5199 and 5200, in old PowerShell
  windows. Close them before the next run.
- Not confirmed: that the stack was stopped after today's runs.
- Everything open in the November 16 entry stays open.

**Resume here**

Two tracks. For edge vision, take the first valid under-load run: start one dev server
with `CAMDASH_SERVER` set, open the dashboard in a PC browser, join the room, open the
camera at full size, and confirm the phone's table reads 720p near 2,000 kbit/s. Then
run each phone twice for 30 minutes, once with models off as the baseline and once with
pose on WebGL, and write the results into a report under `docs/field-tests/`. Add the
device-name field first. `spikes/edge-vision/README.md` has the steps. For Phase 1,
task 6 continues exactly as the November 16 entry describes.

## 2026-11-16 — Delay measured on Wi-Fi; capture shows only ciphertext

**Done**

- Deployed the stats readouts and the latency clock (commit `5f75f95`). The stack had
  stopped answering before the deploy: ports 80 and 443 accepted connections and sent
  nothing. The deploy brought it back, and the public smoke test now passes, TURN check
  included.
- Repeated the phone test with numbers. Report:
  `docs/field-tests/2026-11-16-measured-phone-test.md`.
- Found the cause of the first test's one-second delay. GrapheneOS's browser sets **WebRTC
  IP handling policy** to its strictest value, which forces media onto TCP. With the
  policy on **Default** the path is `direct, UDP`.
- Measured the delay on Wi-Fi over UDP: 0.21 s in the grid and 0.27–0.30 s focused at
  720p, with nothing limiting quality.
- Tested 5G on a roaming SIM. The stream starved over UDP and over TCP: under 100 kbit/s
  and a round trip of 150–1000 ms, though a speed test measured 33 Mbit/s up.
- Captured 45 seconds of traffic on the server and wrote `infra/vps/capture_check.py` to
  classify it. All 13,649 packets were STUN, DTLS, SRTP, SRTCP, or TLS. A viewer with a
  wrong passphrase reported **Cannot decrypt**.
- Merged pull requests 17 (the report) and 18 (the capture check, its README section, and
  the capture results).
- Stopped the stack after testing.

**Decided**

- A capture and a keyless viewer together meet the ciphertext criterion. A capture alone
  shows only that the wire is encrypted, because SRTP hides media with or without the
  end-to-end layer; the viewer with a wrong passphrase shows that the server forwards
  nothing readable.
- A roaming SIM does not count as a carrier for the exit criteria. Mobile-data results
  wait for local SIMs.
- Still no bitrate, codec, or buffer changes. Wi-Fi needs none, and the roaming result
  has no known cause to tune against.

**Open**

- Why roaming 5G starves. Candidates, unranked: the route from the roaming network to the
  server, the carrier's handling of real-time traffic, and the browser's bandwidth
  estimate on a link whose latency quintuples under load.
- Why the stack stopped answering between November 13 and the deploy. Nobody inspected
  the containers before the deploy cleared it.
- A browser that forbids UDP falls back to TCP with no notice. The camera page could warn
  when its path is TCP.
- The test phone stays on the strict WebRTC policy, its normal state, so it streams over
  TCP until the policy is set to **Default**. Set it before any UDP measurement. A team
  phone left on its defaults would behave the same way, which strengthens the case for
  the warning above.
- Not confirmed: that root's SSH access is closed (`bootstrap.sh --disable-root-ssh`).
- The capture `session.pcap` sits in `C:\Users\Edgar\camdash-capture\`, outside the
  repository; delete it. The two stray SSH key pairs are gone from the project folder.
- Dependabot pull requests 14, 15, and 16 are open with green CI. Number 15 moves
  `@types/node` from 24 to 26 and deserves a look before merging.
- Untested: a local SIM, a second carrier, an iPhone with Safari, a stock Android phone,
  desktop Firefox, the dashboard on a phone, the TURN relay, and several cameras at once.
- The Claude Docs original of the spec still predates the design review.

**Resume here**

Phase 1, task 6 continues. Three of its measurements need no new hardware, so take them
first: force one client through the TURN relay and measure its delay, which also closes
the last open check in `infra/compose/README.md`; join as a viewer from desktop Firefox;
and view the dashboard on a phone. Record each in a new report under `docs/field-tests/`.
The rest waits for hardware: local SIMs on two carriers and two more phones, one of them
an iPhone. Phase 1 closes when three phone browsers on mobile data across two carriers
stream with measured delay under 1 s on the UDP path. The small code task of a TCP-path
warning on the camera page can land at any time.

## 2026-11-13 — Stack live on a real server; first phone streams

**Done**

- Built the dashboard view (Phase 1, task 4). Tasks 1–5 of Phase 1 are merged.
- Wrote and merged the VPS setup scripts and runbook (`infra/vps/`).
- Deployed to a real server: a Contabo Cloud VPS (4 vCPUs, 8 GB, Ubuntu) at
  `169.58.75.98`, under the domain `trolotoi.com` (registered at Hostinger). The
  bootstrap, deploy, and settings scripts all ran there on their first real use.
- Passed the public smoke test on five of six checks; the sixth (TURN) failed only
  because the PC had cached the record's earlier absence. A direct check confirmed valid
  Let's Encrypt certificates for all three names and a working TURN listener on 443.
- Ran the first real-phone test: a Pixel 9a streamed encrypted video to the dashboard on
  Wi-Fi and on mobile data. Report: `docs/field-tests/2026-11-13-first-phone-test.md`.
- Built the measuring tools for the next test: a stats readout on both pages and a
  millisecond clock on the dashboard.

**Decided**

- Contabo, not Hetzner, hosts the server. Its live-video performance is unmeasured; the
  scripts set up any Ubuntu server, so moving stays cheap.
- Edgar runs the SSH commands himself in Git Bash, because his key has a passphrase.
  Claude checks the server from outside with `smoke_test.py --public trolotoi.com`.
- Measure before tuning: no bitrate, codec, or buffer changes until the stats readout
  gives numbers.

**Open**

- Delay was about one second and quality middling, both judged by eye. The causes are
  unknown.
- Not confirmed: that root's SSH access was closed (`bootstrap.sh --disable-root-ssh`),
  and that the stack was stopped after testing. Until Phase 2, the dev access token is the
  stack's only lock.
- Two stray SSH key pairs (`CameraDashboardKey`, `Dashboard_Access`) sit in the project
  folder on Edgar's PC. Git ignores them locally; they should be deleted.
- Untested: an iPhone with Safari, a stock Android phone, a second carrier, the TURN
  relay, several cameras at once, and a packet capture on the server.
- The Claude Docs original of the spec still predates the design review.

**Resume here**

Phase 1, task 6: measurements. The stats readout and the latency clock are built; check
that their pull request is merged, then deploy it (`infra/vps/deploy.sh
camdash@169.58.75.98`, run by Edgar in Git Bash). Repeat the phone test with **Show
stats** on at both ends and **Show clock** on the dashboard, and record the numbers in a
new report under `docs/field-tests/`. Read the path line first: anything but `direct, UDP`
explains the delay. Then read the camera's `quality limited by` line before changing any
bitrate or codec. Phase 1 closes when its
exit criteria in `docs/implementation-plan.md` pass: three phones across two carriers,
measured delay under 1 s on the UDP path, and a packet capture showing only ciphertext.

## 2026-11-12 — Protocol package built; design review rewrites the plan

**Done**

- Built `packages/protocol` (Phase 0, task 8): `SignedMessage` and `ControlEnvelope`
  schemas, generated TypeScript types and Pydantic models, shared fixtures, and a CI job
  that fails on stale generated code. Merged as pull request 3.
- Added the session ID to the control envelope (Phase 0, task 9). Phase 0 is complete.
- Drafted the Phase 1 server stack (task 1): compose file, API and Caddy images, and a
  smoke test that also runs in CI. Tested locally; not yet run on a VPS.
- Added the dev-only token endpoint (Phase 1, task 2): `POST /dev/tokens` issues LiveKit
  join tokens with minimal grants per role, behind one shared access token.
- Built the browser camera page (Phase 1, task 3): it joins a room, encrypts with its own
  key, and publishes 720p simulcast video and audio. Playwright tests run it with a fake
  camera against the stack, locally and in CI.
- Wrote the VPS setup scripts and runbook (`infra/vps/`): server hardening, deploy from a
  committed version, generated secrets, and a public mode for the smoke test. Tested in a
  container; not yet run on a real server.
- Built the dashboard view (Phase 1, task 4): one tile per camera, decrypted in the
  browser, low layer in the grid and high layer plus audio on focus. Browser tests prove
  the encryption end to end: the wrong passphrase decodes nothing.
- Fixed the secret-scan job, which lacked permission to read pull request commits.
- Reviewed the whole design and wrote the outcome into the docs: a revised `docs/spec.md`,
  a reordered `docs/implementation-plan.md`, a rewritten ADR 0002, and new ADRs 0005–0007.
  Merged as pull request 4.
- Merged Dependabot pull requests 1 (TypeScript 7) and 2 (uvicorn minimum version).

**Decided**

- A device joins the team only when a trusted device signs it onto a roster; the server
  cannot add one (N7, ADR 0002).
- Each camera encrypts with its own media key. The pairing QR code carries a one-time
  pairing secret, never a media key (ADR 0002).
- The camera is the only recorder; one pipeline covers phone storage, server storage, and
  gap filling (ADR 0005).
- The browser camera comes first; the native app moves to Phase 6 (ADR 0006).
- OpenAPI is the REST contract; JSON Schema stays the control-message contract (ADR 0007).
- ADR 0002 is accepted, including the Ed25519 signing key pair per device.
- v1 drops the 2FA app, Garage, viewer-side recording, and the recorder bot.

**Open**

- The Claude Docs original of the spec predates the review: update it or retire it.
- Phase 1 needs a VPS, a domain, and SIM cards on two carriers. Edgar rents the server and
  sets DNS (`infra/vps/README.md`, steps 1–2); the scripts do the rest.

**Resume here**

Phase 1, task 6: measurements on real phones and carriers. Tasks 1–5 are built and pass
against the local stack with a fake camera. Everything left in Phase 1 needs the VPS:
deploy with `infra/vps/README.md`, then run the four VPS checks and the latency, carrier,
and browser-matrix measurements. Task 6 (carrier measurements) and
the four VPS checks in `infra/compose/README.md` need the VPS, a domain, and SIM cards.

## 2026-11-08 — Spec imported, plan written, repository live

**Done**

- Imported the spec from the Claude Docs document *Camera Sensor Dashboard — Spec* into
  `docs/spec.md`. The architecture diagram stayed behind; the spec links to the source doc.
- Wrote `docs/implementation-plan.md`: nine phases ordered by risk, with exit criteria and
  requirement traceability.
- Wrote ADRs 0001–0004: LiveKit, the E2EE key scheme (proposed), React Native over
  Flutter, and monorepo tooling.
- Scaffolded the monorepo: FastAPI API in ports-and-adapters layout with a health endpoint;
  React + Vite dashboard with a grid placeholder; uv and npm workspaces; CI, Dependabot,
  pre-commit hooks, and a pull request template. Placeholder READMEs mark the modules later
  phases build.
- Created the private repository
  [BoopyTheTurtle/camera-dashboard](https://github.com/BoopyTheTurtle/camera-dashboard);
  CI passes on all three jobs.

**Decided**

- Stay on GitHub Free. `main` has no branch protection, because Free offers none for
  private repositories; work through pull requests by habit.
- Commits use the GitHub noreply address, set in this repository's git config only.

**Open**

- Confirm the Ed25519 signing key pair per device (ADR 0002) before Phase 2.
- Gather Phase 1 prerequisites: Apple Developer account, EU VPS and domain, SIM cards on two
  carriers.
- Moderate `npm audit` advisory in ESLint's minimatch dependency (dev tooling only); left
  for Dependabot.

**Resume here**

Phase 0, task 8: build `packages/protocol` — JSON Schema for the version 1 control-message
envelope, code generation to TypeScript and Python, and a CI check for stale generated
code. Phase 0 then closes, and Phase 1 spikes follow once the prerequisites arrive.
