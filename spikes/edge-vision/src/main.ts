import { runCandidate, type Result } from "./bench";
import { mediapipeCandidates } from "./runners/mediapipe";
import { ortCandidates } from "./runners/ort";
import type { Candidate, Frame } from "./runners/types";

const candidates: Candidate[] = [...mediapipeCandidates, ...ortCandidates];

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

const envBox = element<HTMLPreElement>("env");
const sourceSelect = element<HTMLSelectElement>("source");
const secondsInput = element<HTMLInputElement>("seconds");
const candidateBox = element<HTMLFieldSetElement>("candidates");
const startButton = element<HTMLButtonElement>("start");
const stopButton = element<HTMLButtonElement>("stop");
const copyButton = element<HTMLButtonElement>("copy");
const statusLine = element<HTMLParagraphElement>("status");
const resultsBody = element<HTMLTableSectionElement>("results");
const video = element<HTMLVideoElement>("video");
const synthetic = element<HTMLCanvasElement>("synthetic");

interface Environment {
  userAgent: string;
  cores: number;
  crossOriginIsolated: boolean;
  webgpu: string;
  webgl2: boolean;
  /** Time for a fixed arithmetic loop: tens of ms with JIT, many times that without. */
  jitProbeMs: number;
}

function jitProbe(): number {
  const start = performance.now();
  let sum = 0;
  for (let i = 0; i < 30_000_000; i++) sum = (sum + i * (i & 7)) % 1_000_003;
  // Use the result so the loop cannot be discarded.
  return Math.round(performance.now() - start) + (sum < 0 ? 1 : 0);
}

async function describeEnvironment(): Promise<Environment> {
  let webgpu = "unavailable";
  // `navigator.gpu` is absent where WebGPU is disabled (GrapheneOS's browser).
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (gpu) {
    try {
      const adapter = (await gpu.requestAdapter()) as {
        info?: { vendor?: string; architecture?: string };
      } | null;
      webgpu = adapter
        ? `available (${adapter.info?.vendor ?? "?"} ${adapter.info?.architecture ?? ""})`.trim()
        : "API present, no adapter";
    } catch (error) {
      webgpu = `error: ${String(error)}`;
    }
  }
  return {
    userAgent: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    crossOriginIsolated: self.crossOriginIsolated,
    webgpu,
    webgl2: document.createElement("canvas").getContext("webgl2") !== null,
    jitProbeMs: jitProbe(),
  };
}

let stopSynthetic = () => {};

/** Draws a moving pattern so each inference sees a different frame. */
function startSynthetic(): Frame {
  const context = synthetic.getContext("2d");
  let running = true;
  const draw = (time: number) => {
    if (!running || !context) return;
    const { width, height } = synthetic;
    const gradient = context.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, `hsl(${(time / 20) % 360} 60% 45%)`);
    gradient.addColorStop(1, `hsl(${(time / 20 + 120) % 360} 60% 25%)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#eee";
    const x = ((time / 4) % (width + 200)) - 200;
    context.fillRect(x, height * 0.3, 200, height * 0.5);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  stopSynthetic = () => {
    running = false;
  };
  return synthetic;
}

async function startCamera(): Promise<Frame> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.srcObject = stream;
  await video.play();
  return video;
}

function stopCamera() {
  const stream = video.srcObject;
  if (stream instanceof MediaStream) stream.getTracks().forEach((track) => track.stop());
  video.srcObject = null;
}

function cell(text: string | number | null): HTMLTableCellElement {
  const td = document.createElement("td");
  td.textContent = text === null ? "–" : String(text);
  return td;
}

function addRow(result: Result) {
  const row = document.createElement("tr");
  row.append(
    cell(result.label),
    cell(result.backend),
    cell(result.loadMs),
    cell(result.medianMs),
    cell(result.p90Ms),
    cell(result.perSecond),
    cell(result.runs),
    cell(result.note),
  );
  resultsBody.append(row);
}

for (const candidate of candidates) {
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.value = candidate.id;
  box.checked = candidate.preselect;
  label.append(box, ` ${candidate.label} · ${candidate.backend}`);
  candidateBox.append(label);
}

const environment = describeEnvironment();
void environment.then((env) => {
  envBox.textContent = JSON.stringify(env, null, 2);
});

let stopRequested = false;
let results: Result[] = [];
let lastSource = "";

// Phones kill a tab that uses too much memory and reload it, which wipes the
// run. Progress is saved after every candidate so the reload can say what
// finished and which candidate was running when the tab died.
const SAVED_RUN = "edge-vision-run";

function saveRun(running: string | null) {
  try {
    localStorage.setItem(SAVED_RUN, JSON.stringify({ source: lastSource, results, running }));
  } catch {
    // Storage can be refused (private browsing); the run itself is unaffected.
  }
}

function restoreRun() {
  try {
    const saved = localStorage.getItem(SAVED_RUN);
    if (!saved) return;
    const run = JSON.parse(saved) as { source: string; results: Result[]; running: string | null };
    lastSource = run.source;
    results = run.results;
    results.forEach(addRow);
    if (run.running) {
      const crashed: Result = {
        id: "reloaded",
        label: run.running,
        backend: "",
        loadMs: null,
        medianMs: null,
        p90Ms: null,
        perSecond: null,
        runs: 0,
        note: "the browser reloaded the page during this candidate",
      };
      results.push(crashed);
      addRow(crashed);
      statusLine.textContent = `The page reloaded while running ${run.running}. Rows above it finished first.`;
      saveRun(null);
    }
  } catch {
    // A corrupt record is not worth failing the page over.
  }
}
restoreRun();

startButton.addEventListener("click", () => {
  void (async () => {
    const chosen = new Set(
      [...candidateBox.querySelectorAll<HTMLInputElement>("input:checked")].map((b) => b.value),
    );
    const queue = candidates.filter((candidate) => chosen.has(candidate.id));
    const seconds = Math.max(2, Number(secondsInput.value) || 20);
    stopRequested = false;
    results = [];
    resultsBody.replaceChildren();
    startButton.disabled = true;
    stopButton.disabled = false;
    lastSource = sourceSelect.value;

    try {
      const frame = lastSource === "camera" ? await startCamera() : startSynthetic();
      for (const [index, candidate] of queue.entries()) {
        if (stopRequested) break;
        statusLine.textContent = `Running ${index + 1} of ${queue.length}: ${candidate.label} on ${candidate.backend}`;
        saveRun(`${candidate.label} · ${candidate.backend}`);
        const result = await runCandidate(candidate, frame, seconds, () => stopRequested);
        results.push(result);
        addRow(result);
        saveRun(null);
      }
      statusLine.textContent = stopRequested ? "Stopped." : "Done.";
    } catch (error) {
      statusLine.textContent = `Could not start: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      stopCamera();
      stopSynthetic();
      startButton.disabled = false;
      stopButton.disabled = true;
    }
  })();
});

stopButton.addEventListener("click", () => {
  stopRequested = true;
});

copyButton.addEventListener("click", () => {
  void (async () => {
    const report = {
      takenAt: new Date().toISOString(),
      source: lastSource,
      environment: await environment,
      results,
    };
    const text = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      statusLine.textContent = "Results copied.";
    } catch {
      // Clipboard access can be refused; show the text for a manual copy.
      envBox.textContent = text;
      statusLine.textContent = "Clipboard refused; the JSON is shown under Device.";
    }
  })();
});
