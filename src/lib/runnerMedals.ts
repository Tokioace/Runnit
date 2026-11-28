import type { RaceHistoryItem, StoredGhostSession } from './runnerHistory';

export function runnerMedals(races: readonly RaceHistoryItem[], ghosts: readonly StoredGhostSession[], now: number) {
  const recorded = (date: string) => Number.isFinite(now) && Number.isFinite(Date.parse(date)) && Date.parse(date) <= now;
  const duels = races.filter(r => r.completed && !r.archivedPersonal && Number.isFinite(r.timeMs) && r.timeMs > 0 && recorded(r.occurredAt));
  const solo = ghosts.filter(g => g.run_state === 'finished' && [50,75,100].includes(g.target_distance_m) &&
    typeof g.elapsed_ms === 'number' && Number.isFinite(g.elapsed_ms) && g.elapsed_ms > 0 && recorded(g.created_at));
  return [
    { id: 'first-duel', name: 'FIRST DUEL', description: '1 abgeschlossenes Duell', earned: duels.length > 0 },
    { id: 'first-win', name: 'FIRST WIN', description: '1 gespeicherter Duellsieg', earned: duels.some(r => r.outcome === 'won') },
    { id: 'first-ghost', name: 'GHOST RUNNER', description: '1 abgeschlossenes Solo-Training', earned: solo.length > 0 },
    { id: 'triple-distance', name: 'TRIPLE DISTANCE', description: 'Ghost Runs über 50, 75 und 100 m', earned: [50,75,100].every(d => solo.some(g => g.target_distance_m === d)) },
  ];
}
