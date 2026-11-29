/** Match the existing bounded GO sound handoff. This is a provisional
 * local scheduling tolerance, not a validated GPS accuracy threshold. */
export function canStartGhostCountdown(startsAtMs: number, nowMs: number, visible: boolean): boolean {
  return visible && Number.isFinite(startsAtMs) && Number.isFinite(nowMs) &&
    nowMs >= startsAtMs && nowMs - startsAtMs <= 700;
}

/** A transient watch error during countdown can recover before GO.
 * The caller must invalidate the anchor and require a fresh fix. */
export function canRecoverGhostCountdownGpsError(phase: string, code: number): boolean {
  return phase === 'countdown' && (code === 2 || code === 3);
}
