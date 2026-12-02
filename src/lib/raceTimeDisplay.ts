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
