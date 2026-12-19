import { isSprintDistance, type SprintDistance } from './sprintDistance.ts';
import { raceCentiseconds } from './raceTimeDisplay.ts';
import { calculateActivityTotals, currentLocalWeekStart, type ActivityTotals, isRecordedBy, type RaceHistoryItem, type StoredGhostSession } from './runnerHistory.ts';

type StatsDay = { key: string; label: string; sessions: number; measuredDistanceM: number };
type StatsOverview = {
  days: StatsDay[];
  completedDuels: number; wins: number; losses: number; ties: number;
  ghostTrainings: number; soloTrainings: number; trainingDays: number;
  soloMeasuredDistanceM: number | null;
  totalRecordedDistanceM: number | null;
  weeklyMeasuredDistanceM: number | null;
  activeDaysThisWeek: number;
  currentStreak: number;
  bestTimes: Record<SprintDistance, number | null>;
  ghostBestTimes: Record<SprintDistance, number | null>;
};

const finiteNonnegative = (v: number | null | undefined): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

const dateKey = (stamp: string): string | null => {
  const date = new Date(stamp);
  if (!Number.isFinite(date.getTime())) return null;
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
};
const localKey = (date: Date): string => [
  date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')
].join('-');

/**
 * Aggregates only authenticated Supabase history. No fake demo values:
 * - an unpaired duel is not a completed race;
 * - a stopped ghost training is not an activity;
 * - a configured target distance is never substituted for missing GPS.
 * Ghost sessions are counted as solo trainings (not twice).
 */
export function calculateStatsOverview(
  races: readonly RaceHistoryItem[],
  ghostSessions: readonly StoredGhostSession[],
  now: Date = new Date(),
  totals: ActivityTotals = calculateActivityTotals(races, ghostSessions, currentLocalWeekStart(now), now.getTime())
): StatsOverview {
  const asOfMs = now.getTime();
  const completed = races.filter(r=>isSprintDistance(r.distanceM) && r.completed && r.timeMs>0 && Number.isFinite(r.timeMs) &&
    isRecordedBy(r.occurredAt, asOfMs));
  const finishedGhosts = ghostSessions.filter(g=>isSprintDistance(g.target_distance_m) && g.run_state==='finished' &&
    typeof g.elapsed_ms==='number' && Number.isFinite(g.elapsed_ms) && g.elapsed_ms>0 &&
    isRecordedBy(g.created_at, asOfMs));

  const today = new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const monday = new Date(currentLocalWeekStart(now));
  const labels = ['MO','DI','MI','DO','FR','SA','SO'];
  const days: StatsDay[] = labels.map((label,i)=>{
    const day = new Date(monday);
    day.setDate(monday.getDate()+i);
    return {key:localKey(day),label,sessions:0,measuredDistanceM:0};
  });
  const byKey = new Map(days.map(day=>[day.key,day]));
  const activeDates = new Set<string>();
  let totalDistance = 0, totalMeasurements = 0;
  const trainingDates = new Set<string>();
  let soloDistance = 0, soloMeasurements = 0;
  const add = (stamp:string, distance:number|null|undefined) => {
    const key=dateKey(stamp);
    if (!key) return;
    activeDates.add(key);
    const day=byKey.get(key);
    if(day)day.sessions++;
    if(finiteNonnegative(distance)){
      totalDistance+=distance;
      totalMeasurements++;
      if(day)day.measuredDistanceM+=distance;
    }
  };
  completed.forEach(r=>add(r.occurredAt,r.measuredDistanceM));
  finishedGhosts.forEach(g=>{
    add(g.created_at,g.observed_distance_m);
    const date = dateKey(g.created_at);
    if(date)trainingDates.add(date);
    if(finiteNonnegative(g.observed_distance_m)){
      soloDistance+=g.observed_distance_m;
      soloMeasurements++;
    }
  });

  // An active streak includes today, or ends yesterday when no run yet today.
  const cursor = new Date(today);
  if(!activeDates.has(localKey(cursor)))cursor.setDate(cursor.getDate()-1);
  let streak=0;
  while(streak<366 && activeDates.has(localKey(cursor))){
    streak++;
    cursor.setDate(cursor.getDate()-1);
  }
  return {
    days,
    completedDuels:totals.completedDuels,
    wins:totals.wins,
    losses:totals.losses,
    ties:totals.ties,
    ghostTrainings:finishedGhosts.length,
    soloTrainings:finishedGhosts.length,
    trainingDays:trainingDates.size,
    soloMeasuredDistanceM:soloMeasurements?soloDistance:null,
    totalRecordedDistanceM:totalMeasurements?totalDistance:null,
    weeklyMeasuredDistanceM:totals.weeklyDistanceM,
    activeDaysThisWeek:days.filter(d=>d.sessions>0).length,
    currentStreak:streak,
    bestTimes:{50:totals.best50Ms,60:totals.best60Ms,100:totals.best100Ms},
    ghostBestTimes: totals.ghostBestTimes,
  };
}

export function formatStatsDistance(distanceM: number|null|undefined): string {
  return finiteNonnegative(distanceM) ? (distanceM/1000).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' km' : '—';
}
export function weeklyGoalDisplay(distanceM: number|null, goalM: number|null) {
  const distance=formatStatsDistance(distanceM);
  if (!finiteNonnegative(distanceM) || !finiteNonnegative(goalM) || goalM===0)
    return {distance, percent:null, remaining:null};
  if (distanceM>=goalM) return {distance, percent:100, remaining:null};
  const percent=Math.round(distanceM/goalM*100);
  if (percent<100 && distance!==formatStatsDistance(goalM)) return {distance, percent, remaining:null};
  // Both the percentage and the two-decimal km reading can round up
  // before the finish. Count only whole metres crossed in this interval.
  const gap=goalM-distanceM;
  const remaining='Noch '+(Number.isInteger(gap)?'':'weniger als ')+Math.ceil(gap)+' m';
  return {distance:Math.floor(distanceM).toLocaleString('de-DE')+' m', percent:99, remaining};
}
export function formatStatsTime(timeMs: number|null|undefined): string {
  if (!finiteNonnegative(timeMs) || timeMs===0) return '—';
  const cs=raceCentiseconds(timeMs);
  const min=Math.floor(cs/6000);
  const sec=Math.floor(cs/100)%60;
  return String(min).padStart(2,'0')+':'+String(sec).padStart(2,'0')+','+String(cs%100).padStart(2,'0');
}
export function clampProgress(progress:number):number {
  return Number.isFinite(progress)?Math.min(1,Math.max(0,progress)):0;
}
