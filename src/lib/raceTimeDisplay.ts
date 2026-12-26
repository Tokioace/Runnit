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

// GPS training compares the two visible clocks, never a sub-fix
// crossing or a race verdict. Equal labels need not mean identical fixes.
export function routeGhostGap(mine:number|null|undefined, ghost:number|null|undefined) {
  if (mine==null || ghost==null || !Number.isSafeInteger(mine) || !Number.isSafeInteger(ghost) ||
      mine<=0 || ghost<=0) return null;
  if (mine===ghost) return 'Gleiche Zeit wie dein Ghost';
  const ticks=Math.abs(raceCentiseconds(mine)-raceCentiseconds(ghost));
  if (!ticks) return 'Gleiche Anzeige wie dein Ghost';
  const gap=ticks<6000 ? formatRaceSeconds(ticks*10).replace('.',',')+' s' : formatRaceClock(ticks*10)+' min';
  return gap+(mine<ghost?' schneller':' langsamer')+' als dein Ghost';
}

/** Duo displays share a precision. A photo finish must not look like a tie.
 * The gap is computed from stored times, never rounded string differences. */
function preciseComparison(mine: number, rival: number | null, gapInMs: boolean) {
  const gap = rival === null ? 0 : Math.abs(mine - rival);
  return rival !== null && gap > 0 && (gap < 10 ||
    (gapInMs && gap % 10 !== 0) ||
    Math.abs(raceCentiseconds(mine) - raceCentiseconds(rival)) !== raceCentiseconds(gap));
}

export function comparisonClock(precise: boolean) {
  return (ms: number) => (precise ? (ms / 1000).toFixed(3) : formatRaceSeconds(ms)).replace('.', ',') + ' s';
}

// A selected training can differ from another saved run by a single
// millisecond. Carry the measured value, never a parsed label.
export function trainingTime(ms:number) {
  return comparisonClock(ms%10!==0)(ms);
}

// A confirmed Solo is itself selectable for a later run, including the
// first Solo with no previous reference. Never round away its last digit.
export function preciseTrainingTime(ms:number,reference?:number) {
  return ms%10!==0 || (Number.isSafeInteger(reference) && reference>0 && reference%10!==0);
}

export function comparisonSeconds(mine: number, rival: number | null, gapInMs = false) {
  return comparisonClock(preciseComparison(mine, rival, gapInMs));
}

export function preciseDuelFinish(mine: number, rival?: number) {
  return Number.isSafeInteger(mine) && mine > 0 && Number.isSafeInteger(rival) && rival > 0 &&
    preciseComparison(mine, rival, Math.abs(mine - rival) < 1000);
}

export function duelComparison(mine: number, rival: number) {
  const gap = Math.abs(mine - rival);
  const seconds = comparisonClock(preciseDuelFinish(mine, rival));
  return {
    mine: seconds(mine), rival: seconds(rival),
    gap: gap === 0 ? null : gap < 1000 ? gap + ' ms' : seconds(gap)
  };
}
