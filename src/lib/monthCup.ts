import { isSprintDistance, type SprintDistance } from './sprintDistance.ts';

type Finish = {
  mode: string;
  distance: number;
  ms: number;
  at?: number;
  routeId?: string | null;
  interrupted?: boolean;
};

const target = 3;
type Month = { month: number; dates: Set<number>; best: number };

// Personal display only. The caller supplies the bounded, already confirmed
// account history. Group by local calendar dates, never by 24-hour intervals.
export function monthCup(recent: readonly Finish[], distance: SprintDistance, nowMs: number) {
  const now = new Date(nowMs);
  const month = now.getMonth();
  const start = new Date(now.getFullYear(), month, 1).getTime();
  const periods = new Map<number, Month>();
  for (const {mode, distance: meters, at, ms, routeId, interrupted} of recent) {
    if (!isSprintDistance(meters) || meters !== distance || routeId != null || interrupted ||
      (mode !== 'duel' && mode !== 'ghost') || !Number.isSafeInteger(ms) || ms <= 0 ||
      at == null || !Number.isSafeInteger(at) || at <= 0 || at > nowMs || !Number.isFinite(start)) continue;
    const date = new Date(at);
    const key = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
    const period = periods.get(key) ?? { month: key, dates: new Set<number>(), best: ms };
    period.dates.add(date.getDate());
    period.best = Math.min(period.best, ms);
    periods.set(key, period);
  }
  const current = periods.get(start);
  const days = Math.min(current?.dates.size ?? 0, target);
  const today = current?.dates.has(now.getDate()) ?? false;
  const remaining = new Date(now.getFullYear(), month + 1, 0).getDate() - now.getDate() + (today ? 0 : 1);
  return {
    month: start, days, today, target, earned: days === target, possible: days + remaining >= target,
    best: current?.best ?? null,
    dates: [...current?.dates ?? []].sort((a,b) => a-b).slice(0, target),
    previous: [...periods.values()].filter(p => p.month < start && p.dates.size >= target)
      .sort((a,b) => b.month - a.month)
      .map(({month, best}) => ({month, best})),
  };
}
