/** Round milliseconds to centiseconds once, before decimal formatting.
 * Callers retain their own missing-value and unit presentation policies.
 * This is display-only; stored milliseconds and race outcomes are unchanged. */
export function raceCentiseconds(ms: number): number {
  return Math.round(ms / 10);
}

export function formatRaceSeconds(ms: number): string {
  const cs = raceCentiseconds(ms);
  if (!Number.isFinite(cs)) return '—';
  const absolute = Math.abs(cs);
  return (cs < 0 ? '-' : '') + Math.floor(absolute / 100) + '.' + String(absolute % 100).padStart(2, '0');
}

export function formatRaceClock(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const ticks = raceCentiseconds(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return Math.floor(ticks / 6000) + ':' + pad(Math.floor(ticks / 100) % 60) + ',' + pad(ticks % 100);
}

/** Duo displays share a precision. A photo finish must not look like a tie.
 * The gap is computed from stored times, never rounded string differences. */
export function duelComparison(mine: number, rival: number) {
  const gap = Math.abs(mine - rival);
  const close = gap > 0 && gap < 10;
  const seconds = (ms: number) => (close ? (ms / 1000).toFixed(3) : formatRaceSeconds(ms)).replace('.', ',') + ' s';
  return {
    mine: seconds(mine), rival: seconds(rival),
    gap: gap === 0 ? null : gap < 1000 ? gap + ' ms' : seconds(gap)
  };
}
