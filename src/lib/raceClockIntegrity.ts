/** Compare clock drift in milliseconds without imposing a mode-specific policy.
 * Invalid measurements fail closed. Callers retain their own clock anchors
 * and backward-clock rules.
 */
export function raceClockDriftExceeded(driftMs: number, toleranceMs: number): boolean {
  return !Number.isFinite(driftMs) || !Number.isFinite(toleranceMs) ||
    toleranceMs < 0 || Math.abs(driftMs) > toleranceMs;
}

/** Display-only elapsed interval on one monotonic clock. The caller owns
 * clock-integrity checks, lifecycle and the authoritative GPS finish. */
export function raceMonotonicElapsedMs(startMonoMs: number, nowMonoMs: number): number {
  return Math.max(0, nowMonoMs - startMonoMs);
}
