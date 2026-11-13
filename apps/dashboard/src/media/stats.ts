// Turns raw WebRTC statistics into the few numbers a person needs to judge a stream.
// Pure functions over plain data, so they can be tested without a browser.

/** One entry of an RTCStatsReport, read loosely: browsers differ in which fields they fill. */
export type Stat = { id: string; type: string } & Record<string, unknown>;

/** Every stat from one moment. Rates come from comparing two samples. */
export interface Sample {
  /** Milliseconds, from the same clock for every sample (performance.now()). */
  at: number;
  stats: Stat[];
}

export function toSample(report: Iterable<[string, unknown]> | undefined, at: number): Sample {
  return { at, stats: report ? [...report].map(([, stat]) => stat as Stat) : [] };
}

const num = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const byId = (sample: Sample | undefined, id: unknown) => sample?.stats.find((stat) => stat.id === id);

/** Change in a counter per second between two samples; undefined until both exist. */
function rate(current: Stat, previous: Stat | undefined, field: string, seconds: number): number | undefined {
  const now = num(current[field]);
  const before = num(previous?.[field]);
  if (now === undefined || before === undefined || seconds <= 0 || now < before) return undefined;
  return (now - before) / seconds;
}

/** Average of `total / count` over the interval between two samples, in milliseconds. */
function averageMs(current: Stat, previous: Stat | undefined, total: string, count: string): number | undefined {
  const dTotal = (num(current[total]) ?? 0) - (num(previous?.[total]) ?? 0);
  const dCount = (num(current[count]) ?? 0) - (num(previous?.[count]) ?? 0);
  return previous && dCount > 0 ? (dTotal / dCount) * 1000 : undefined;
}

const codecOf = (sample: Sample, stat: Stat) => str(byId(sample, stat.codecId)?.mimeType)?.replace(/^video\//, "");

// --- Network path ----------------------------------------------------------------------

export interface PathSummary {
  /** `direct`: media goes straight to the server. `relayed`: it passes through TURN. */
  kind: "direct" | "relayed";
  /** `udp`, `tcp`, or for a relay the way the relay is reached: `udp`, `tcp`, `tls`. */
  protocol: string;
  /** Round trip between this device and the server. */
  rttMs?: number;
  label: string;
}

export function summarizePath(sample: Sample): PathSummary | undefined {
  const transport = sample.stats.find((stat) => stat.type === "transport" && stat.selectedCandidatePairId);
  const pair =
    byId(sample, transport?.selectedCandidatePairId) ??
    sample.stats.find((stat) => stat.type === "candidate-pair" && stat.nominated === true && stat.state === "succeeded");
  if (!pair) return undefined;

  const local = byId(sample, pair.localCandidateId);
  const remote = byId(sample, pair.remoteCandidateId);
  const relayed = local?.candidateType === "relay" || remote?.candidateType === "relay";
  const protocol = (relayed ? str(local?.relayProtocol) : undefined) ?? str(local?.protocol) ?? "unknown";
  const rtt = num(pair.currentRoundTripTime);

  return {
    kind: relayed ? "relayed" : "direct",
    protocol,
    rttMs: rtt === undefined ? undefined : rtt * 1000,
    label: relayed ? `relayed (TURN over ${protocol.toUpperCase()})` : `direct, ${protocol.toUpperCase()}`,
  };
}

// --- Receiving (dashboard) -------------------------------------------------------------

export interface InboundSummary {
  width?: number;
  height?: number;
  fps?: number;
  kbps?: number;
  /** Share of packets lost over the last interval. */
  lossPercent?: number;
  /** Time frames wait in the playout buffer before they are shown. */
  bufferMs?: number;
  decodeMs?: number;
  codec?: string;
}

export function summarizeInbound(current: Sample, previous?: Sample): InboundSummary | undefined {
  const stat = current.stats.find((entry) => entry.type === "inbound-rtp" && entry.kind === "video");
  if (!stat) return undefined;
  const before = byId(previous, stat.id);
  const seconds = previous ? (current.at - previous.at) / 1000 : 0;

  const bytes = rate(stat, before, "bytesReceived", seconds);
  const lost = rate(stat, before, "packetsLost", seconds);
  const received = rate(stat, before, "packetsReceived", seconds);
  const lossPercent = lost !== undefined && received !== undefined && lost + received > 0 ? (lost / (lost + received)) * 100 : undefined;

  return {
    width: num(stat.frameWidth),
    height: num(stat.frameHeight),
    fps: num(stat.framesPerSecond),
    kbps: bytes === undefined ? undefined : (bytes * 8) / 1000,
    lossPercent,
    bufferMs: averageMs(stat, before, "jitterBufferDelay", "jitterBufferEmittedCount"),
    decodeMs: averageMs(stat, before, "totalDecodeTime", "framesDecoded"),
    codec: codecOf(current, stat),
  };
}

// --- Sending (camera) ------------------------------------------------------------------

export interface OutboundLayer {
  rid: string;
  width?: number;
  height?: number;
  fps?: number;
  kbps?: number;
}

export interface OutboundSummary {
  /** Simulcast layers being sent right now, smallest first. Paused layers are left out. */
  layers: OutboundLayer[];
  /** Total across layers. */
  kbps?: number;
  /** What holds quality down, as the browser reports it: `none`, `bandwidth`, `cpu`, `other`. */
  limitation: string;
  encodeMs?: number;
  codec?: string;
}

export function summarizeOutbound(current: Sample, previous?: Sample): OutboundSummary | undefined {
  const stats = current.stats.filter((entry) => entry.type === "outbound-rtp" && entry.kind === "video");
  if (stats.length === 0) return undefined;
  const seconds = previous ? (current.at - previous.at) / 1000 : 0;

  const layers: (OutboundLayer & { limitation: string; encodeMs?: number })[] = [];
  for (const stat of stats) {
    const before = byId(previous, stat.id);
    const bytes = rate(stat, before, "bytesSent", seconds);
    const sending = stat.active !== false && (bytes === undefined || bytes > 0);
    if (!sending) continue;
    layers.push({
      rid: str(stat.rid) ?? "-",
      width: num(stat.frameWidth),
      height: num(stat.frameHeight),
      fps: num(stat.framesPerSecond),
      kbps: bytes === undefined ? undefined : (bytes * 8) / 1000,
      limitation: str(stat.qualityLimitationReason) ?? "none",
      encodeMs: averageMs(stat, before, "totalEncodeTime", "framesEncoded"),
    });
  }
  layers.sort((a, b) => (a.width ?? 0) - (b.width ?? 0));

  const rates = layers.map((layer) => layer.kbps).filter((kbps): kbps is number => kbps !== undefined);
  const top = layers.at(-1);
  const first = stats[0];
  return {
    layers: layers.map(({ rid, width, height, fps, kbps }) => ({ rid, width, height, fps, kbps })),
    kbps: rates.length > 0 ? rates.reduce((sum, kbps) => sum + kbps, 0) : undefined,
    limitation: layers.find((layer) => layer.limitation !== "none")?.limitation ?? "none",
    encodeMs: top?.encodeMs,
    codec: first ? codecOf(current, first) : undefined,
  };
}

// --- Formatting ------------------------------------------------------------------------

const round = (value: number | undefined, unit: string, digits = 0) =>
  value === undefined ? `– ${unit}` : `${value.toFixed(digits)} ${unit}`;
const size = (width?: number, height?: number) => (width && height ? `${width}×${height}` : "–×–");

export function describePath(path: PathSummary | undefined): string {
  return path ? `path ${path.label} · round trip ${round(path.rttMs, "ms")}` : "path –";
}

export function describeInbound(inbound: InboundSummary | undefined): string[] {
  if (!inbound) return ["no video statistics yet"];
  return [
    `${size(inbound.width, inbound.height)} · ${round(inbound.fps, "fps")} · ${round(inbound.kbps, "kbit/s")} · ${inbound.codec ?? "–"}`,
    `buffer ${round(inbound.bufferMs, "ms")} · decode ${round(inbound.decodeMs, "ms", 1)} · loss ${round(inbound.lossPercent, "%", 1)}`,
  ];
}

export function describeOutbound(outbound: OutboundSummary | undefined): string[] {
  if (!outbound) return ["no video statistics yet"];
  return [
    `sending ${round(outbound.kbps, "kbit/s")} · ${outbound.codec ?? "–"} · encode ${round(outbound.encodeMs, "ms", 1)}`,
    `quality limited by: ${outbound.limitation}`,
    ...outbound.layers.map((layer) => `layer ${layer.rid}: ${size(layer.width, layer.height)} · ${round(layer.fps, "fps")} · ${round(layer.kbps, "kbit/s")}`),
  ];
}
