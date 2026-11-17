import type { Candidate, Frame } from "./runners/types";

export interface Result {
  id: string;
  label: string;
  backend: string;
  loadMs: number | null;
  medianMs: number | null;
  p90Ms: number | null;
  perSecond: number | null;
  runs: number;
  note: string;
}

const WARMUP_RUNS = 5;

/** Value at quantile q (0..1) of an ascending-sorted, non-empty list. */
export function quantile(sorted: number[], q: number): number {
  const index = Math.min(sorted.length - 1, Math.floor(q * sorted.length));
  return sorted[index] ?? NaN;
}

// A macrotask yield keeps the page responsive and lets the camera deliver a
// new frame; the wait is excluded from the timings.
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const round = (value: number) => Math.round(value * 10) / 10;

export async function runCandidate(
  candidate: Candidate,
  frame: Frame,
  seconds: number,
  shouldStop: () => boolean,
): Promise<Result> {
  const result: Result = {
    id: candidate.id,
    label: candidate.label,
    backend: candidate.backend,
    loadMs: null,
    medianMs: null,
    p90Ms: null,
    perSecond: null,
    runs: 0,
    note: "",
  };
  const runner = candidate.create();
  try {
    const loadStart = performance.now();
    await runner.load();
    result.loadMs = round(performance.now() - loadStart);

    for (let i = 0; i < WARMUP_RUNS; i++) {
      await runner.infer(frame, performance.now());
      await yieldToBrowser();
    }

    const times: number[] = [];
    const deadline = performance.now() + seconds * 1000;
    while (performance.now() < deadline && !shouldStop()) {
      const start = performance.now();
      await runner.infer(frame, start);
      times.push(performance.now() - start);
      await yieldToBrowser();
    }
    if (times.length === 0) {
      result.note = "stopped before the first measured run";
      return result;
    }

    // Slowing over the run hints at thermal throttling.
    const tenth = Math.max(1, Math.floor(times.length / 10));
    const mean = (list: number[]) => list.reduce((sum, t) => sum + t, 0) / list.length;
    const drift = mean(times.slice(-tenth)) / mean(times.slice(0, tenth));
    if (times.length >= 30 && drift > 1.25) {
      result.note = `last tenth ${drift.toFixed(2)}x slower than first`;
    }

    const sorted = [...times].sort((a, b) => a - b);
    const median = quantile(sorted, 0.5);
    result.runs = times.length;
    result.medianMs = round(median);
    result.p90Ms = round(quantile(sorted, 0.9));
    result.perSecond = round(1000 / median);
  } catch (error) {
    result.note = error instanceof Error ? error.message : String(error);
  } finally {
    runner.dispose();
  }
  return result;
}
