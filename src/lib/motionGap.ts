/** Maximum interval between consecutive motion observations before a gap. */
export const MAX_MOTION_GAP_MS = 250;

type ExplicitMotionEdges = Readonly<{ leading?: boolean; trailing?: boolean }>;

/** Missing observations at either edge of a known race window are gaps too.
 * Empty recordings retain zero counted gaps; absence is reported by sample count.
 * Cap the combined count to the number of samples for sparse reports.
 */
export function motionWindowGapCount(startMs: number, endMs: number, firstMs: number | undefined, lastMs: number | undefined, samples: number, internalGaps: number, explicitEdges?: ExplicitMotionEdges): number {
  if (firstMs === undefined || lastMs === undefined) return internalGaps;
  return Math.min(samples, internalGaps +
    Number(Boolean(explicitEdges?.leading) || firstMs - startMs > MAX_MOTION_GAP_MS) +
    Number(Boolean(explicitEdges?.trailing) || endMs - lastMs > MAX_MOTION_GAP_MS));
}

/** Coverage of ordered, valid samples already restricted to the given window.
 * Explicit discontinuities use the index of the first sample after recovery. */
export function summarizeMotionWindow<T>(samples: readonly T[], timestamp: (sample: T) => number,
  startMs: number, endMs: number, discontinuities?: Pick<ReadonlySet<number>, 'has'>, explicitEdges?: ExplicitMotionEdges) {
  let observed = 0;
  let gaps = 0;
  for (let i = 1; i < samples.length; i++) {
    const interval = timestamp(samples[i]) - timestamp(samples[i - 1]);
    if (interval > MAX_MOTION_GAP_MS || discontinuities?.has(i)) gaps++;
    else observed += interval;
  }
  gaps = motionWindowGapCount(startMs, endMs, samples.length ? timestamp(samples[0]) : undefined,
    samples.length ? timestamp(samples[samples.length - 1]) : undefined, samples.length, gaps, explicitEdges);
  const duration = endMs - startMs;
  return { coverage: Number.isFinite(duration) && duration > 0 ? Math.min(1, observed / duration) : 0, gaps };
}
