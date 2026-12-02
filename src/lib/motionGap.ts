/** Maximum interval between consecutive motion observations before a gap. */
export const MAX_MOTION_GAP_MS = 250;

/** Missing observations at either edge of a known race window are gaps too.
 * Empty recordings retain zero counted gaps; absence is reported by sample count.
 * Cap the combined count to the number of samples for sparse reports.
 */
export function motionWindowGapCount(startMs: number, endMs: number, firstMs: number | undefined, lastMs: number | undefined, samples: number, internalGaps: number): number {
  if (firstMs === undefined || lastMs === undefined) return internalGaps;
  return Math.min(samples, internalGaps + Number(firstMs - startMs > MAX_MOTION_GAP_MS) + Number(endMs - lastMs > MAX_MOTION_GAP_MS));
}
