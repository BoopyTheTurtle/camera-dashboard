/**
 * Number of grid columns for a given feed count: the smallest near-square layout.
 * 1 → 1, 2 → 2, 3–4 → 2, 5–6 → 3, 7–9 → 3, 10 → 4.
 */
export function gridColumns(feedCount: number): number {
  if (!Number.isInteger(feedCount) || feedCount < 0) {
    throw new RangeError(`feedCount must be a non-negative integer, got ${feedCount}`);
  }
  return Math.max(1, Math.ceil(Math.sqrt(feedCount)));
}
