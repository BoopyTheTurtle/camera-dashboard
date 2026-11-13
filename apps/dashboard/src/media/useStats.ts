import { useEffect, useState } from "react";

import { type Sample, toSample } from "./stats";

/** Anything LiveKit can report statistics for: a local or a remote track. */
export interface StatsSource {
  getRTCStatsReport(): Promise<RTCStatsReport | undefined>;
}

export interface StatsSamples {
  current?: Sample;
  previous?: Sample;
}

const NONE: StatsSamples = {};

/**
 * Samples a track's statistics every `intervalMs` while `enabled`, keeping the latest two
 * samples so rates can be computed. Costs nothing while disabled.
 */
export function useStats(source: StatsSource | undefined, enabled: boolean, intervalMs = 2000): StatsSamples {
  const [held, setHeld] = useState<{ source: StatsSource; samples: StatsSamples } | undefined>();

  useEffect(() => {
    if (!enabled || !source) return;
    let cancelled = false;

    const sample = async () => {
      const report = await source.getRTCStatsReport();
      if (cancelled) return;
      const current = toSample(report, performance.now());
      setHeld((before) => ({
        source,
        // A sample from another track would give nonsense rates, so it is dropped.
        samples: { current, previous: before?.source === source ? before.samples.current : undefined },
      }));
    };

    void sample();
    const timer = setInterval(() => void sample(), intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [source, enabled, intervalMs]);

  return enabled && source && held?.source === source ? held.samples : NONE;
}
