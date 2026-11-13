import { describe, expect, it } from "vitest";

import { formatClock } from "./LatencyClock";

describe("formatClock", () => {
  it("shows hours, minutes, seconds, and milliseconds, zero-padded", () => {
    expect(formatClock(new Date(2026, 10, 13, 9, 5, 7, 42))).toBe("09:05:07.042");
    expect(formatClock(new Date(2026, 10, 13, 23, 59, 59, 999))).toBe("23:59:59.999");
    expect(formatClock(new Date(2026, 10, 13, 0, 0, 0, 0))).toBe("00:00:00.000");
  });
});
