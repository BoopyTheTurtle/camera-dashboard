import { describe, expect, it } from "vitest";

import {
  type Sample,
  type Stat,
  describeInbound,
  describeOutbound,
  describePath,
  summarizeInbound,
  summarizeOutbound,
  summarizePath,
  toSample,
} from "./stats";

const sample = (at: number, ...stats: Stat[]): Sample => ({ at, stats });

const codec: Stat = { id: "codec1", type: "codec", mimeType: "video/VP8" };

function pathStats(local: Partial<Stat>, pair: Partial<Stat> = {}): Stat[] {
  return [
    { id: "t1", type: "transport", selectedCandidatePairId: "p1" },
    { id: "p1", type: "candidate-pair", localCandidateId: "l1", remoteCandidateId: "r1", currentRoundTripTime: 0.042, ...pair },
    { id: "l1", type: "local-candidate", candidateType: "srflx", protocol: "udp", ...local },
    { id: "r1", type: "remote-candidate", candidateType: "host", protocol: "udp" },
  ];
}

describe("toSample", () => {
  it("flattens a stats report, and tolerates a missing one", () => {
    const report = new Map<string, unknown>([["codec1", codec]]);
    expect(toSample(report, 5)).toEqual({ at: 5, stats: [codec] });
    expect(toSample(undefined, 5)).toEqual({ at: 5, stats: [] });
  });
});

describe("summarizePath", () => {
  it("reports a direct UDP path with its round trip", () => {
    const path = summarizePath(sample(0, ...pathStats({})));
    expect(path).toMatchObject({ kind: "direct", protocol: "udp", label: "direct, UDP" });
    expect(path?.rttMs).toBeCloseTo(42);
  });

  it("reports a direct TCP path", () => {
    expect(summarizePath(sample(0, ...pathStats({ protocol: "tcp" })))?.label).toBe("direct, TCP");
  });

  it("reports a relay and how the relay is reached", () => {
    const path = summarizePath(sample(0, ...pathStats({ candidateType: "relay", relayProtocol: "tls" })));
    expect(path).toMatchObject({ kind: "relayed", protocol: "tls", label: "relayed (TURN over TLS)" });
  });

  it("falls back to the nominated pair when the transport names none", () => {
    const stats = pathStats({}, { nominated: true, state: "succeeded" }).filter((stat) => stat.type !== "transport");
    expect(summarizePath(sample(0, ...stats))?.label).toBe("direct, UDP");
  });

  it("returns nothing before a path is chosen", () => {
    expect(summarizePath(sample(0))).toBeUndefined();
    expect(describePath(undefined)).toBe("path –");
  });
});

describe("summarizeInbound", () => {
  const inbound = (extra: Partial<Stat>): Stat => ({
    id: "in1",
    type: "inbound-rtp",
    kind: "video",
    codecId: "codec1",
    frameWidth: 320,
    frameHeight: 180,
    framesPerSecond: 20,
    ...extra,
  });

  it("gives size and codec from one sample, and no rates yet", () => {
    const summary = summarizeInbound(sample(1000, codec, inbound({ bytesReceived: 1000 })));
    expect(summary).toMatchObject({ width: 320, height: 180, fps: 20, codec: "VP8" });
    expect(summary?.kbps).toBeUndefined();
    expect(summary?.bufferMs).toBeUndefined();
  });

  it("derives bitrate, loss, buffer, and decode time from two samples", () => {
    const before = sample(
      1000,
      inbound({ bytesReceived: 100_000, packetsReceived: 900, packetsLost: 0, jitterBufferDelay: 10, jitterBufferEmittedCount: 100, totalDecodeTime: 1, framesDecoded: 100 }),
    );
    const now = sample(
      3000,
      codec,
      inbound({ bytesReceived: 150_000, packetsReceived: 990, packetsLost: 10, jitterBufferDelay: 12, jitterBufferEmittedCount: 140, totalDecodeTime: 1.08, framesDecoded: 140 }),
    );

    const summary = summarizeInbound(now, before);

    expect(summary?.kbps).toBeCloseTo(200); // 50 000 bytes in 2 s
    expect(summary?.lossPercent).toBeCloseTo(10); // 10 lost of 100
    expect(summary?.bufferMs).toBeCloseTo(50); // 2 s of delay over 40 frames
    expect(summary?.decodeMs).toBeCloseTo(2);
  });

  it("ignores a counter that went backwards, as after a reconnect", () => {
    const before = sample(1000, inbound({ bytesReceived: 500_000 }));
    const now = sample(3000, inbound({ bytesReceived: 1_000 }));
    expect(summarizeInbound(now, before)?.kbps).toBeUndefined();
  });

  it("returns nothing without a video stream, and says so", () => {
    expect(summarizeInbound(sample(0, codec))).toBeUndefined();
    expect(describeInbound(undefined)).toEqual(["no video statistics yet"]);
  });

  it("describes a stream in two lines", () => {
    const lines = describeInbound({ width: 320, height: 180, fps: 20, kbps: 151.4, lossPercent: 0, bufferMs: 48.2, decodeMs: 1.96, codec: "VP8" });
    expect(lines).toEqual(["320×180 · 20 fps · 151 kbit/s · VP8", "buffer 48 ms · decode 2.0 ms · loss 0.0 %"]);
  });
});

describe("summarizeOutbound", () => {
  const layer = (rid: string, width: number, extra: Partial<Stat>): Stat => ({
    id: `out-${rid}`,
    type: "outbound-rtp",
    kind: "video",
    codecId: "codec1",
    rid,
    frameWidth: width,
    frameHeight: (width * 9) / 16,
    framesPerSecond: 30,
    qualityLimitationReason: "none",
    ...extra,
  });

  it("lists the layers smallest first and totals their bitrate", () => {
    const before = sample(0, layer("f", 1280, { bytesSent: 0 }), layer("q", 320, { bytesSent: 0 }), layer("h", 640, { bytesSent: 0 }));
    const now = sample(
      2000,
      codec,
      layer("f", 1280, { bytesSent: 400_000, totalEncodeTime: 0.6, framesEncoded: 60 }),
      layer("q", 320, { bytesSent: 40_000 }),
      layer("h", 640, { bytesSent: 100_000 }),
    );

    const summary = summarizeOutbound(now, before);

    expect(summary?.layers.map((entry) => entry.rid)).toEqual(["q", "h", "f"]);
    expect(summary?.layers[2]?.kbps).toBeCloseTo(1600);
    expect(summary?.kbps).toBeCloseTo(2160);
    expect(summary?.encodeMs).toBeCloseTo(10);
    expect(summary).toMatchObject({ limitation: "none", codec: "VP8" });
  });

  it("names what limits quality when any layer is limited", () => {
    const now = sample(0, layer("q", 320, {}), layer("f", 1280, { qualityLimitationReason: "bandwidth" }));
    expect(summarizeOutbound(now)?.limitation).toBe("bandwidth");
  });

  it("leaves out layers that are paused or send nothing", () => {
    const before = sample(0, layer("q", 320, { bytesSent: 0 }), layer("h", 640, { bytesSent: 500 }), layer("f", 1280, { bytesSent: 0 }));
    const now = sample(
      2000,
      layer("q", 320, { bytesSent: 40_000 }),
      layer("h", 640, { bytesSent: 500 }), // nobody watches it: dynacast paused it
      layer("f", 1280, { bytesSent: 0, active: false }),
    );
    expect(summarizeOutbound(now, before)?.layers.map((entry) => entry.rid)).toEqual(["q"]);
  });

  it("describes what is being sent", () => {
    const lines = describeOutbound({
      layers: [{ rid: "q", width: 320, height: 180, fps: 20, kbps: 160 }],
      kbps: 160,
      limitation: "cpu",
      encodeMs: 4.25,
      codec: "VP8",
    });
    expect(lines).toEqual(["sending 160 kbit/s · VP8 · encode 4.3 ms", "quality limited by: cpu", "layer q: 320×180 · 20 fps · 160 kbit/s"]);
  });

  it("returns nothing without outgoing video", () => {
    expect(summarizeOutbound(sample(0, codec))).toBeUndefined();
  });
});
