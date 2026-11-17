# Edge Vision — Feasibility Spec

Nov 17, 2026 · draft · branch `spike/edge-vision`

> **Status.** This spec describes a feasibility study. It changes nothing in
> [`spec.md`](spec.md), and its code lives in `spikes/edge-vision/`, which never merges
> into `apps/`, `packages/`, or `services/`. If the study passes, a follow-up spec and an
> ADR carry the feature into the product.

## Overview and goals

The camera phone runs small computer-vision models on its own frames and raises an alert
when it sees a hazard. The study asks one question: can a phone browser do this while it
streams, without hurting the stream?

- **Edge means the camera phone.** Frames are analysed in the browser camera page, before
  encryption. No frame, crop, or embedding goes to the server or to a third party.
- **The stream stays as it is.** Detection adds an alert; it changes neither what the
  camera publishes nor when.
- **Alerts advise; a person decides.** The system draws a viewer's eye to a tile and
  never acts alone. It therefore favours catching events over avoiding false alarms.
- **Scene:** an indoor room of the kind found in a care home, camera on a fixed mount,
  people large in frame. Everyone filmed during the study has consented.
- **Second output:** a table rating each hazard as reliable, marginal, or unreliable on
  phone-sized models.

## Scope

| In the study | Left for later |
| --- | --- |
| Falls, fire and smoke, intrusion, weapons | Streaming only when an event occurs |
| Inference in the browser camera page | Native-app inference (NNAPI, Core ML) |
| Alert on the dashboard with sound and acknowledgement | Notifications to a closed dashboard, which would pass through the server |
| Three encrypted stills per alert, kept on the camera | Video clips, which wait for the recording pipeline |
| Pretrained weights under permissive licences | Fine-tuning on our own footage, unless a hazard has no usable pretrained model |
| Audio ignored | Sound-based detection (alarms, cries) |

Filming care residents brings consent and GDPR duties. The study avoids them by filming
only consenting testers; a product would have to meet them.

## Requirements

| ID | Requirement |
| --- | --- |
| E1 | Inference runs on the camera phone in the browser camera page; frames never leave the device unencrypted |
| E2 | Model files and runtime code load from our own origin; no CDN, no third-party script, no telemetry |
| E3 | The live stream holds 720p30 and under 1 s delay while models run |
| E4 | An alert is a signed message from the camera on the existing E2EE data channel: hazard, confidence, time, bounding box, snapshot id |
| E5 | The dashboard marks the tile, plays a sound, logs the event, and holds the alert until a viewer acknowledges it |
| E6 | On each alert the camera keeps three stills (before, at, and after the trigger), encrypts them, and stores them locally |
| E7 | A viewer opens an alert's stills from the dashboard; they travel over the E2EE channel and decrypt on the viewer's device |
| E8 | Intrusion is a rule: a person detected in a marked zone or during marked hours |
| E9 | Models, weights, and runtimes carry permissive licences (Apache-2.0, MIT, BSD) |

## Design

**Pipeline.** The camera page clones the camera track at low resolution and hands its
frames to a Web Worker. The worker runs a model on a few frames each second, a temporal
rule turns per-frame results into an event, and the page sends the alert and saves the
stills.

```
camera track ─┬─> LiveKit publish (unchanged, E2EE)
              └─> low-res clone ─> Worker: model ─> temporal rule ─> alert + stills
```

**Frame tap.** `MediaStreamTrackProcessor` delivers frames to a worker. Chrome exposes it
on the main thread; Safari is reported to support it from version 18 in workers, for
video only. The fallback is `requestVideoFrameCallback` with an `OffscreenCanvas`. The
spike confirms which path each phone takes.

**One model does two jobs.** A multi-person pose model yields both a person's presence,
which serves the intrusion rule, and body keypoints, which serve the fall rule. Fire and
weapons need a separate object detector, run on alternate frames so both fit the budget.

**Fall rule.** The first version is geometric: a torso near horizontal and hips near the
floor, held for several seconds, raises the alert. The rule needs only a few frames per
second, which suits a phone. Someone lying down on purpose triggers it too; the three
stills let a viewer tell the difference. A learned temporal classifier replaces the rule
only if the rule fails the accuracy target.

**Temporal confirmation.** Every hazard must persist across several frames before it
alerts. One study of fire detection found that confirmation across a clip cut false
alarms on negative clips from 52% to 4%.

**Alert message.** The spike drafts a JSON Schema for the alert inside
`spikes/edge-vision/`. The camera signs it with its Ed25519 key, and it carries the
session and a sequence number, as control commands do. A product version would move the
schema into `packages/protocol`.

**Stills.** The worker keeps a short ring buffer of low-resolution frames. On an alert
the camera encrypts three of them as ADR 0005 treats recording segments: a fresh
XChaCha20-Poly1305 key per alert, sealed to every member device on the verified roster,
then discarded. The camera stores the ciphertext in the browser's origin-private file
system and cannot read it back.

## Removability

Deleting `spikes/edge-vision/` and this file removes the study completely. Four rules
keep that true:

- **Everything lives in one folder.** Code, the draft alert schema, model files, test
  pages, and notes sit in `spikes/edge-vision/`, with its own `package.json`. The folder
  joins no root workspace, CI job, compose file, or deploy script.
- **The study edits nothing outside that folder.** `apps/`, `packages/`, `services/`, and
  `infra/` stay byte-for-byte as they are. No feature flag, route, or dependency enters
  the product for the study's sake.
- **Dependencies point one way.** The spike may import `packages/crypto-ts` and
  `packages/protocol`; nothing imports the spike. Where it needs code from `apps/`, it
  copies that code.
- **The spike brings its own pages.** Its camera page publishes its own E2EE stream, and
  its viewer page shows the alert, the sound, and the stills. Requirements E5 and E7
  are met there, and the product dashboard stays untouched.

Model weights stay out of git; a script in the folder downloads them and checks their
hashes. The branch `spike/edge-vision` carries the work, so abandoning the study before
merge costs one branch deletion.

## Security

The design keeps every existing promise. The server sees neither frames nor alerts,
because both travel on the E2EE channel, and it holds no still at all. The camera seals
still keys only to roster keys it has verified. All cryptography goes through
`packages/crypto-ts`.

Two points are new. Model weights become code the camera trusts, so they load from our
origin under the same Content Security Policy as the page, with a pinned hash. Alerts
also add metadata: the server can see that a camera sent a data message at a certain
time, though it cannot read it. A product version could pad or batch messages to hide
this; the study records the leak and leaves it.

## Candidates

### Runtimes

| Runtime | Licence | Notes |
| --- | --- | --- |
| LiteRT.js (`@litertjs/core`) | Apache-2.0 | Google's browser runtime, released July 2026; WebGPU and WASM backends; pre- and post-processing are ours to write |
| MediaPipe Tasks (web) | Apache-2.0 | Ready-made pose landmarker and object detector with pipelines included; least work for a first measurement |
| ONNX Runtime Web | MIT | WebGPU and WASM providers; the route for detectors published as ONNX (D-FINE, RF-DETR, YOLOX) |

Every runtime needs a WASM fallback, because WebGPU is missing or disabled on some
phones (see Risks).

### Models

| Job | Candidate | Licence | Notes |
| --- | --- | --- | --- |
| Pose | MoveNet MultiPose Lightning | Apache-2.0 | Up to six people, 17 keypoints, built for phones |
| Pose | BlazePose Lite (MediaPipe Pose Landmarker) | Apache-2.0 | 33 landmarks; about 20 ms on a Pixel 3 GPU natively, browser speed unmeasured |
| Pose | RTMPose-t/s | Apache-2.0 | Higher accuracy, needs a person detector in front |
| Detection | EfficientDet-Lite0 (MediaPipe Object Detector) | Apache-2.0 | COCO classes including person; the quick baseline |
| Detection | D-FINE-N | Apache-2.0 | Smallest of a recent transformer family |
| Detection | RF-DETR Nano | Apache-2.0 | Nano to Large weights are Apache-2.0; the smaller Atto, Femto, and Pico weights carry Roboflow's own licence and are excluded |
| Detection | YOLOX-Nano / Tiny | Apache-2.0 | Older, small, well-understood |
| Benchmark only | Ultralytics YOLO | AGPL-3.0 | Measured for comparison, excluded by E9 |
| Excluded | RTMDet | GPL-3.0 | Copyleft |

The search found no trustworthy pretrained fire or weapon model under a permissive
licence. Those two hazards therefore need a permissive detector fine-tuned on a public
dataset, on a PC, then quantized to 8-bit integers for the phone. This is the one place
the study trains anything.

### Datasets

| Hazard | Dataset | Use | Caveat |
| --- | --- | --- | --- |
| Falls | OmniFall (eight staged datasets plus OOPS-Fall, real accidents) | Accuracy, staged and real | Licence unconfirmed |
| Falls | Le2i, UR Fall | Quick first checks | Small and staged |
| Fire, smoke | D-Fire (about 21,500 images, with hard negatives) | Fine-tuning and test | Licence unconfirmed |
| Weapons | CCTV-Gun | Test | Built to expose weak cross-dataset results |
| All | Clips we stage in a room | The deciding test | Few events |

Check each dataset's licence before downloading it.

## Expected reliability

These are expectations from published work; the study replaces them with measurements.

| Hazard | Expectation | Why |
| --- | --- | --- |
| Intrusion (person in zone) | Reliable | Person detection is the most mature task in the field |
| Fall | Marginal to reliable in a lit room | Papers report 90–99% on staged sets, but models trained on staged falls lose much of their sensitivity on real accidents (0.21–0.82 in OmniFall) |
| Fire, smoke | Marginal | One 2026 preprint saw models drop from 71–79% mAP on D-Fire to under 4% on other datasets; lamps, sunsets, and screens cause false alarms |
| Weapons | Unreliable | Small objects, few pixels, poor cross-dataset results; deployed systems have produced both false alarms and misses |

## Feasibility criteria

The study passes when, on each test phone, for 30 minutes with models running:

1. the stream holds 720p30 and under 1 s delay;
2. the worker completes at least 2 inferences per second;
3. the phone shows no thermal step-down;
4. on test clips, the system catches at least 90% of falls and raises at most 1 false
   alert per camera-hour.

Missing any of the first three sends the design to its fallback: inference in the
dashboard, on frames the viewer has already decrypted. That keeps the privacy goal and
costs a requirement that someone's dashboard stay open. Criterion 4 is judged per
hazard and fills the reliability table; weapons stay outside it.

Browsers expose no temperature. The study reads thermal step-down from proxies: WebRTC's
`qualityLimitationReason` turning to `cpu`, a falling capture frame rate, and inference
time drifting upward. The existing stats readouts already show the first two.

**Test phones:** Pixel 9a (GrapheneOS), a Xiaomi Poco on Wi-Fi, and an iPhone; record
each model and browser version in the report. Dark rooms are measured and reported, and
do not count toward passing.

## Study plan

1. **Benchmark page.** A page in `spikes/edge-vision/` runs each model on each runtime
   and backend against the phone's camera with no stream, and reports inference time.
   This step alone may end the study.
2. **Under load.** The best two combinations run beside a live E2EE stream for 30
   minutes per phone. Criteria 1–3.
3. **Accuracy offline.** The same quantized models run over the datasets on a PC.
   Criterion 4, first pass.
4. **Staged clips.** Testers stage falls, ordinary activity, and lying down on purpose
   in a room, in light and in the dark. Criterion 4, deciding pass.
5. **Alert path.** One hazard runs end to end: signed alert, tile, sound,
   acknowledgement, three stills opened from the dashboard.
6. **Report.** `docs/field-tests/` gets the measurements, the reliability table, and a
   verdict: proceed on the phone, fall back to the dashboard, or stop.

## Risks

| Risk | Impact | Answer |
| --- | --- | --- |
| GrapheneOS's browser disables WebGPU, and runs WebAssembly through an interpreter unless JIT is switched on for the site | The Pixel 9a, our main test phone, may run models many times slower than a stock phone | Measure three ways in step 1: default settings, JIT enabled for the site, and Chrome installed on the same phone |
| Inference competes with the video encoder for CPU and heat | Stream quality drops; E3 fails | Low-resolution input, a few frames per second, GPU backend where available; fallback to the dashboard |
| iOS Safari's WebGPU and frame-tap support rest on secondary sources | The iPhone path may differ from this design | Step 1 on the iPhone settles it |
| Models trained on staged falls miss real ones | The 90% figure overstates real performance | Report staged and real (OOPS-Fall) results separately |
| No permissive pretrained fire or weapon model | Fine-tuning enters the study | Limit it to one detector and one dataset per hazard |
| Dataset licences unconfirmed | A dataset may bar our use | Check before download; record the licence in the report |
| A tab in the background stops inference along with the stream | Alerts stop silently | Inherits the browser camera's existing limit; the dashboard already shows a dropped camera |

## Open questions

- Which Poco and iPhone models join the test.
- Whether the Pixel 9a result counts when it needs JIT enabled by hand, given that team
  phones may run stock Android.
- How long a fall must persist before the alert fires. The study starts at 5 seconds and
  tunes on the staged clips.

## Sources

- [GrapheneOS features: Vanadium](https://grapheneos.org/features)
- [LiteRT.js announcement, Google Developers Blog](https://developers.googleblog.com/en/litertjs-googles-high-performance-web-ai-inference/)
- [ONNX Runtime: WebGPU execution provider](https://onnxruntime.ai/docs/execution-providers/WebGPU-ExecutionProvider.html)
- [MediaPipe Pose Landmarker](https://developers.google.cn/mediapipe/solutions/vision/pose_landmarker)
- [RF-DETR model licensing](https://roboflow.com/model-licenses/rf-detr)
- [Lightly: Ultralytics alternatives in 2026](https://lightly.ai/blog/best-ultralytics-alternatives-in-2026)
- [OmniFall: a unified staged-to-wild benchmark](https://arxiv.org/abs/2505.19889v1)
- [Multi-task video surveillance with temporal event validation](https://arxiv.org/pdf/2607.03131)
- [Fire and smoke cross-dataset preprint](https://www.preprints.org/manuscript/202610.2054)
- [CCTV-Gun: benchmarking handgun detection](https://www.arxiv.org/pdf/2303.10703)
- [caniuse: MediaStreamTrackProcessor](https://caniuse.com/mdn-api_mediastreamtrackprocessor)
- [WebKit bug 241124: MediaStreamTrackProcessor in Safari](https://bugs.webkit.org/show_bug.cgi?id=241124)
