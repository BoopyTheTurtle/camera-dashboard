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

The under-load page at `/stream.html`, study step 2. It publishes the phone's camera to
the real stack as an encrypted 720p stream, exactly as the product's camera page does,
runs models on the same frames, and records every ten seconds whether the stream held.
See [Test under load](#test-under-load).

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

## Test under load

The page streams to a running stack, so start the stack first (`infra/vps/README.md`).
Then start the dev server with the stack's address, which makes it forward token
requests there:

```powershell
$env:HTTPS = '1'; $env:CAMDASH_SERVER = 'https://<domain>'; npm run dev
```

1. Open the dashboard in a PC browser, join the room as a viewer with the same
   passphrase, and open this camera at full size. **A run without this does not
   count**: with no viewer LiveKit pauses the video entirely, and with the camera in
   the grid it sends only the 180p layer, so the phone's encoder barely works. The
   dashboard's latency clock also measures the delay; this page cannot.
2. On the phone, open the `Network` address followed by `/stream.html`.
3. Enter the room, a camera name, the access token, and the passphrase: the same values
   the product's camera page takes. The page keeps the two secrets only until the tab
   closes.
4. Choose the models and press **Start**. Leave the phone plugged in, screen on, tab in
   front, for the full 30 minutes.
5. Press **Copy results as JSON** and paste the result into the field-test report.

A run is valid when the **Top layer** column reads 1280×720 (720×1280 with the phone
upright) and **kbit/s** sits near 2,000.

Run one dev server at a time. Two servers started from this folder share a dependency
cache and corrupt it for each other; the page then loads with a dead **Start** button.
Vite moves a second server to the next port without saying much, so check the port it
prints. If a second server is unavoidable, give it its own cache with
`$env:VITE_CACHE_DIR = 'node_modules/.vite-2'`.

Run each phone at least twice: once with both models **Off**, as the baseline, and once
with models on. The difference between the two runs is the cost of inference; a stream
that drops below 720p in both runs has a network or phone problem unrelated to it.

The verdict box applies the study's criteria:

| Line | Passes when |
| --- | --- |
| Stream at 720p, 27+ fps | 95% of windows or more |
| Inference | the slowest window still completes 2 per second |
| Limited by CPU | 5% of windows or fewer; this is the thermal proxy |

Limits to keep in mind: the models run on the main thread, not in a worker as the spec's
design has it, and the page shares the requested rate between the models, so pose and
detector at 5 per second run 2.5 each. The thresholds of 95% and 5% are this page's
reading of "holds 720p30"; the spec gives no tolerance.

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
