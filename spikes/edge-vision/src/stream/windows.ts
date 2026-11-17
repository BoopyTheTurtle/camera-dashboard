// Pure summarising logic for the under-load test: one "window" is ten seconds
// of stream statistics and inference timings. Kept free of browser APIs.

export type Stat = { id: string; type: string } & Record<string, unknown>;

export interface StreamSample {
  /** performance.now() when the report was taken. */
  at: number;
  stats: Stat[];
}

export interface Window {
  /** Seconds since the run began, at the window's end. */
  t: number;
  /** Top simulcast layer being sent. */
  width: number | null;
  height: number | null;
  fps: number | null;
  /** All layers together. */
  kbps: number | null;
  encodeMs: number | null;
  /** `none`, `bandwidth`, `cpu`, or `other`, as the browser reports it. */
  limitation: string;
  rttMs: number | null;
  /** Inferences completed per second over the window. */
  inferPerSecond: number;
  inferMedianMs: number | null;
}

const num = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const round1 = (value: number | undefined): number | null =>
  value === undefined ? null : Math.round(value * 10) / 10;

export function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function summarizeWindow(
  t: number,
  current: StreamSample | undefined,
  previous: StreamSample | undefined,
  inferenceMs: number[],
  windowSeconds: number,
): Window {
  const layers = (current?.stats ?? []).filter(
    (stat) => stat.type === "outbound-rtp" && stat.kind === "video",
  );
  const before = (id: string) => previous?.stats.find((stat) => stat.id === id);
  const seconds = current && previous ? (current.at - previous.at) / 1000 : 0;

  let bytesPerSecond: number | undefined;
  for (const layer of layers) {
    const now = num(layer.bytesSent);
    const then = num(before(layer.id)?.bytesSent);
    if (now !== undefined && then !== undefined && seconds > 0 && now >= then) {
      bytesPerSecond = (bytesPerSecond ?? 0) + (now - then) / seconds;
    }
  }

  // The top layer is the widest one still sending frames.
  const sending = layers.filter((layer) => (num(layer.framesPerSecond) ?? 0) > 0);
  const top = sending.sort((a, b) => (num(b.frameWidth) ?? 0) - (num(a.frameWidth) ?? 0))[0];
  const topBefore = top ? before(top.id) : undefined;
  const encodeTime = (num(top?.totalEncodeTime) ?? 0) - (num(topBefore?.totalEncodeTime) ?? 0);
  const encoded = (num(top?.framesEncoded) ?? 0) - (num(topBefore?.framesEncoded) ?? 0);

  const limited = layers.map((layer) => layer.qualityLimitationReason).find((r) => r && r !== "none");
  const pair = current?.stats.find(
    (stat) => stat.type === "candidate-pair" && stat.nominated === true && stat.state === "succeeded",
  );
  const rtt = num(pair?.currentRoundTripTime);

  return {
    t: Math.round(t),
    width: num(top?.frameWidth) ?? null,
    height: num(top?.frameHeight) ?? null,
    fps: round1(num(top?.framesPerSecond)),
    kbps: bytesPerSecond === undefined ? null : Math.round((bytesPerSecond * 8) / 1000),
    encodeMs: topBefore && encoded > 0 ? round1((encodeTime / encoded) * 1000) : null,
    limitation: typeof limited === "string" ? limited : "none",
    rttMs: rtt === undefined ? null : Math.round(rtt * 1000),
    inferPerSecond: Math.round((inferenceMs.length / windowSeconds) * 10) / 10,
    inferMedianMs: round1(median(inferenceMs)),
  };
}

export interface Verdict {
  windows: number;
  /** Share of windows whose top layer was at least 720p at 27 fps or more. */
  held720p30Percent: number | null;
  cpuLimitedPercent: number | null;
  bandwidthLimitedPercent: number | null;
  minInferPerSecond: number | null;
  medianInferPerSecond: number | null;
  /** Inference time in the last tenth of the run over the first tenth. */
  inferenceDrift: number | null;
  /** Top-layer frame rate in the last tenth of the run over the first tenth. */
  fpsDrift: number | null;
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const percent = (count: number, total: number) => Math.round((count / total) * 1000) / 10;

function drift(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null && v > 0);
  if (known.length < 10) return null;
  const tenth = Math.max(1, Math.floor(known.length / 10));
  return Math.round((mean(known.slice(-tenth)) / mean(known.slice(0, tenth))) * 100) / 100;
}

/** The first window covers start-up, so it is left out of every figure. */
export function judge(all: Window[], inferenceOn: boolean): Verdict {
  const windows = all.slice(1);
  const streaming = windows.filter((w) => w.height !== null);
  const total = streaming.length;
  const rates = windows.map((w) => w.inferPerSecond);
  return {
    windows: windows.length,
    held720p30Percent:
      total === 0
        ? null
        : percent(
            streaming.filter((w) => Math.min(w.width ?? 0, w.height ?? 0) >= 720 && (w.fps ?? 0) >= 27)
              .length,
            total,
          ),
    cpuLimitedPercent: total === 0 ? null : percent(streaming.filter((w) => w.limitation === "cpu").length, total),
    bandwidthLimitedPercent:
      total === 0 ? null : percent(streaming.filter((w) => w.limitation === "bandwidth").length, total),
    minInferPerSecond: inferenceOn && rates.length > 0 ? Math.min(...rates) : null,
    medianInferPerSecond: inferenceOn ? (median(rates) ?? null) : null,
    inferenceDrift: inferenceOn ? drift(windows.map((w) => w.inferMedianMs)) : null,
    fpsDrift: drift(streaming.map((w) => w.fps)),
  };
}
