import { describe, expect, it } from "vitest";

import { gridColumns } from "./grid";

describe("gridColumns", () => {
  it.each([
    [0, 1],
    [1, 1],
    [2, 2],
    [4, 2],
    [5, 3],
    [9, 3],
    [10, 4],
  ])("lays out %i feeds in %i columns", (feeds, columns) => {
    expect(gridColumns(feeds)).toBe(columns);
  });

  it("rejects negative and fractional counts", () => {
    expect(() => gridColumns(-1)).toThrow(RangeError);
    expect(() => gridColumns(1.5)).toThrow(RangeError);
  });
});
