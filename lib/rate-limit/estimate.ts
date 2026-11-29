/**
 * Sliding estimate over the current and previous fixed windows: the previous window counts in proportion to how
 * much of it still overlaps the last `windowSeconds`. This closes the "double budget across a boundary" gap of plain
 * fixed windows without storing one row per request.
 */
export function slidingEstimate(previousCount: number, currentCount: number, elapsedFraction: number): number {
  const f = Math.min(1, Math.max(0, elapsedFraction));
  return previousCount * (1 - f) + currentCount;
}
