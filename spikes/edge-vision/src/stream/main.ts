import { mediapipeCandidates } from "../runners/mediapipe";
import type { Runner } from "../runners/types";
import { type Publisher, startPublisher } from "./publisher";
import { type Stat, type StreamSample, type Window, judge, summarizeWindow } from "./windows";

const WINDOW_SECONDS = 10;
const SAVED_RUN = "edge-vision-stream-run";
const SAVED_FORM = "edge-vision-stream-form";

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

const inputs = {
  room: element<HTMLInputElement>("room"),
  identity: element<HTMLInputElement>("identity"),
  accessToken: element<HTMLInputElement>("accessToken"),
  passphrase: element<HTMLInputElement>("passphrase"),
  pose: element<HTMLSelectElement>("pose"),
  detector: element<HTMLSelectElement>("detector"),
  rate: element<HTMLSelectElement>("rate"),
  minutes: element<HTMLInputElement>("minutes"),
};
const startButton = element<HTMLButtonElement>("start");
const stopButton = element<HTMLButtonElement>("stop");
const copyButton = element<HTMLButtonElement>("copy");
const statusLine = element<HTMLParagraphElement>("status");
const verdictBox = element<HTMLPreElement>("verdict");
const windowsBody = element<HTMLTableSectionElement>("windows");
const video = element<HTMLVideoElement>("video");

interface RunConfig {
  pose: string;
  detector: string;
  targetPerSecond: number;
  minutes: number;
  userAgent: string;
  startedAt: string;
}

interface Run {
  config: RunConfig;
  windows: Window[];
  /** How the run ended; `running` survives only if the browser killed the page. */
  ended: "running" | "completed" | "stopped" | string;
}

let run: Run | undefined;
let stopRequested = false;

// --- Form memory -----------------------------------------------------------------------
// Room and name persist; the two secrets last only for this tab's session.

function restoreForm() {
  try {
    const kept = JSON.parse(localStorage.getItem(SAVED_FORM) ?? "{}") as Record<string, string>;
    inputs.room.value = kept.room ?? "";
    inputs.identity.value = kept.identity ?? "";
    inputs.accessToken.value = sessionStorage.getItem("accessToken") ?? "";
    inputs.passphrase.value = sessionStorage.getItem("passphrase") ?? "";
  } catch {
    // Storage refused: the form simply starts empty.
  }
}

function rememberForm() {
  try {
    localStorage.setItem(
      SAVED_FORM,
      JSON.stringify({ room: inputs.room.value, identity: inputs.identity.value }),
    );
    sessionStorage.setItem("accessToken", inputs.accessToken.value);
    sessionStorage.setItem("passphrase", inputs.passphrase.value);
  } catch {
    // Storage refused: nothing to remember.
  }
}

// --- Rendering -------------------------------------------------------------------------

const show = (value: number | string | null) => (value === null ? "–" : String(value));
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function render() {
  if (!run) return;
  const rows = run.windows.slice(-6).map((w) => {
    const row = document.createElement("tr");
    const cells = [
      clock(w.t),
      w.width && w.height ? `${w.width}×${w.height}` : "–",
      show(w.fps),
      show(w.kbps),
      show(w.encodeMs),
      w.limitation,
      show(w.rttMs),
      show(w.inferPerSecond),
      show(w.inferMedianMs),
    ];
    for (const text of cells) {
      const td = document.createElement("td");
      td.textContent = text;
      row.append(td);
    }
    return row;
  });
  windowsBody.replaceChildren(...rows);

  const inferenceOn = run.config.pose !== "" || run.config.detector !== "";
  const v = judge(run.windows, inferenceOn);
  const pass = (ok: boolean | null) => (ok === null ? "  –  " : ok ? "PASS " : "FAIL ");
  const unwatched = run.windows.slice(1).filter((w) => w.height === null).length;
  verdictBox.textContent = [
    `${v.windows} windows of ${WINDOW_SECONDS} s (${run.ended})`,
    ...(unwatched > 0
      ? [`INVALID for ${unwatched} windows: no video was sent, because no viewer was watching`]
      : []),
    `${pass(v.held720p30Percent === null ? null : v.held720p30Percent >= 95)} stream at 720p, 27+ fps: ${show(v.held720p30Percent)}% of windows (needs 95)`,
    `${pass(v.minInferPerSecond === null ? null : v.minInferPerSecond >= 2)} inference: lowest ${show(v.minInferPerSecond)}/s, median ${show(v.medianInferPerSecond)}/s (needs 2)`,
    `${pass(v.cpuLimitedPercent === null ? null : v.cpuLimitedPercent <= 5)} limited by CPU: ${show(v.cpuLimitedPercent)}% of windows (allows 5)`,
    `      limited by bandwidth: ${show(v.bandwidthLimitedPercent)}% of windows (network, not the phone)`,
    `      drift, last tenth over first: inference time ${show(v.inferenceDrift)}x, frame rate ${show(v.fpsDrift)}x`,
    `      delay under 1 s: read it on the dashboard's latency clock`,
  ].join("\n");
}

function save() {
  try {
    if (run) localStorage.setItem(SAVED_RUN, JSON.stringify(run));
  } catch {
    // Storage refused or full: the run continues unsaved.
  }
}

function restoreRun() {
  try {
    const saved = localStorage.getItem(SAVED_RUN);
    if (!saved) return;
    run = JSON.parse(saved) as Run;
    if (run.ended === "running") {
      run.ended = "the browser reloaded the page";
      save();
      statusLine.textContent = `The page reloaded ${clock(run.windows.at(-1)?.t ?? 0)} into the last run. Its windows are kept.`;
    }
    render();
  } catch {
    run = undefined;
  }
}

// --- The run ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function createRunner(id: string): Runner | undefined {
  return mediapipeCandidates.find((candidate) => candidate.id === id)?.create();
}

async function sample(publisher: Publisher): Promise<StreamSample> {
  const report = await publisher.track.getRTCStatsReport();
  const stats: Stat[] = [];
  report?.forEach((stat) => stats.push(stat as Stat));
  return { at: performance.now(), stats };
}

async function execute() {
  const minutes = Math.max(1, Number(inputs.minutes.value) || 30);
  const targetPerSecond = Number(inputs.rate.value) || 5;
  run = {
    config: {
      pose: inputs.pose.value,
      detector: inputs.detector.value,
      targetPerSecond,
      minutes,
      userAgent: navigator.userAgent,
      startedAt: new Date().toISOString(),
    },
    windows: [],
    ended: "running",
  };
  stopRequested = false;
  rememberForm();

  let lost: string | undefined;
  let publisher: Publisher | undefined;
  let wakeLock: WakeLockSentinel | undefined;
  const runners: Runner[] = [];

  try {
    statusLine.textContent = "Connecting…";
    publisher = await startPublisher(
      {
        room: inputs.room.value.trim(),
        identity: inputs.identity.value.trim(),
        accessToken: inputs.accessToken.value,
        passphrase: inputs.passphrase.value,
      },
      (reason) => {
        lost = reason;
      },
      (step) => {
        statusLine.textContent = step;
      },
    );
    video.srcObject = new MediaStream([publisher.track.mediaStreamTrack]);
    await video.play();
    // The screen must stay on, or the browser suspends the tab and the stream.
    wakeLock = await navigator.wakeLock?.request("screen").catch(() => undefined);

    statusLine.textContent = "Streaming, encrypted. Loading models…";
    for (const id of [run.config.pose, run.config.detector]) {
      const runner = id ? createRunner(id) : undefined;
      if (runner) {
        await runner.load();
        runners.push(runner);
      }
    }

    const began = performance.now();
    const deadline = began + minutes * 60_000;
    const interval = 1000 / targetPerSecond;
    let previous = await sample(publisher);
    let windowEnds = began + WINDOW_SECONDS * 1000;
    let timings: number[] = [];
    let turn = 0;

    while (performance.now() < deadline && !stopRequested && !lost) {
      const tick = performance.now();
      const runner = runners[turn++ % Math.max(1, runners.length)];
      if (runner) {
        await runner.infer(video, tick);
        timings.push(performance.now() - tick);
      }

      if (performance.now() >= windowEnds) {
        const current = await sample(publisher);
        run.windows.push(
          summarizeWindow((performance.now() - began) / 1000, current, previous, timings, WINDOW_SECONDS),
        );
        previous = current;
        timings = [];
        windowEnds += WINDOW_SECONDS * 1000;
        save();
        render();
        const left = `${clock(Math.round((deadline - performance.now()) / 1000))} left.`;
        // With no viewer, LiveKit's dynacast pauses every layer: the encoder idles
        // and the run measures nothing about the stream.
        statusLine.textContent =
          run.windows.at(-1)?.height == null
            ? `NOBODY IS WATCHING, so the phone sends no video and this run does not count. Join this room on the dashboard and open this camera full size. ${left}`
            : `Streaming, encrypted. ${left}`;
      }
      // Hold the target rate; when inference overruns, yield once and go again.
      await sleep(Math.max(0, interval - (performance.now() - tick)));
    }

    run.ended = lost ?? (stopRequested ? "stopped" : "completed");
    statusLine.textContent = lost ?? (stopRequested ? "Stopped." : "Done.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    run.ended = `failed: ${message}`;
    statusLine.textContent = `Could not run: ${message}`;
  } finally {
    runners.forEach((runner) => runner.dispose());
    await wakeLock?.release().catch(() => undefined);
    await publisher?.stop().catch(() => undefined);
    video.srcObject = null;
    save();
    render();
    startButton.disabled = false;
    stopButton.disabled = true;
  }
}

startButton.addEventListener("click", () => {
  startButton.disabled = true;
  stopButton.disabled = false;
  void execute();
});

stopButton.addEventListener("click", () => {
  stopRequested = true;
});

copyButton.addEventListener("click", () => {
  void (async () => {
    if (!run) return;
    const inferenceOn = run.config.pose !== "" || run.config.detector !== "";
    const text = JSON.stringify({ ...run, verdict: judge(run.windows, inferenceOn) }, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      statusLine.textContent = "Results copied.";
    } catch {
      verdictBox.textContent = text;
      statusLine.textContent = "Clipboard refused; the JSON is shown under Verdict.";
    }
  })();
});

// A phone has no console to read, so any stray error goes to the status line.
window.addEventListener("error", (event) => {
  statusLine.textContent = `Page error: ${event.message}`;
});
window.addEventListener("unhandledrejection", (event) => {
  statusLine.textContent = `Page error: ${String(event.reason)}`;
});

restoreForm();
restoreRun();
statusLine.textContent ||= "Ready.";
