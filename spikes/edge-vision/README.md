# Edge vision spike

Throwaway code for the feasibility study in
[`docs/edge-vision-spec.md`](../../docs/edge-vision-spec.md). It never merges into
`apps/`, `packages/`, or `services/`, and deleting this folder removes it completely: it
has its own `package.json` and lockfile, and it joins no root workspace, CI job, or
compose file.

## What is here

The benchmark page, study step 1. It runs each model on each runtime against the phone's
camera, with no stream, and reports how long one inference takes.

| Candidate | Runtime | Backends |
| --- | --- | --- |
| BlazePose Lite (pose) | MediaPipe Tasks | WebGL, WASM |
| EfficientDet-Lite0 int8 (detection) | MediaPipe Tasks | WebGL, WASM |
| YOLOX-Nano, YOLOX-Tiny at 416 px (detection) | ONNX Runtime Web | WebGPU, WASM |

MediaPipe's GPU backend runs on WebGL, so it works where WebGPU is disabled. LiteRT.js,
MoveNet MultiPose, D-FINE-N, and RF-DETR Nano come next; each is one more file in
`src/runners/`.

## Run it

Commands run from this folder, one at a time.

| Task | Command |
| --- | --- |
| Install | `npm install` |
| Copy runtimes and download models | `npm run setup` |
| Serve on this PC | `npm run dev`, then open `http://localhost:5199` |
| Serve to a phone | `$env:HTTPS = '1'; npm run dev` |
| Type-check | `npm run typecheck` |

`npm run setup` copies the runtimes' WebAssembly files out of `node_modules` and
downloads the models listed in `models.json`, so the page loads everything from its own
origin. It checks each model against the SHA-256 in `models.lock.json` and refuses a
file that differs. Weights and runtime binaries stay out of git.

## Measure a phone

1. Put the phone and the PC on the same Wi-Fi and start the server with `HTTPS` set.
   Vite prints a `Network` address.
2. Open that address on the phone and accept the warning about the self-signed
   certificate. Phones grant the camera only to HTTPS pages.
3. Check the **Device** box. It shows whether the browser offers WebGPU and whether the
   page is cross-origin isolated, which WebAssembly threads require.
4. Point the rear camera at a person, leave 20 seconds per candidate, and press
   **Start**.
5. Press **Copy results as JSON** and paste the result into the field-test report.

Measure the Pixel 9a on GrapheneOS three times: in its own browser with default settings,
in that browser with JIT enabled for the site, and in Chrome.

## Reading the numbers

- **Per second** is 1000 divided by the median time. The study needs at least 2.
- Every figure is an upper bound on speed. The page runs models flat out on the main
  thread with nothing else competing; under a live stream, in a worker, a few frames a
  second, the same model runs slower. Step 2 measures that.
- A note such as **last tenth 1.4x slower than first** suggests the phone throttled
  during the run.
- The synthetic input exists to test the page without a camera. It shows no person, so
  the pose model skips its landmark stage and looks faster than it is. Use the camera
  for any figure that enters a report.
- A run that fails shows its error in the **Note** column; a missing WebGPU fails this
  way and the remaining candidates still run.
