import { isRecordedDistance } from './sprintDistance.ts';
import { duelClockDiscontinuous } from './duelClock.ts';

type RaceIdentity = {
  id:string; host_user_id:string; challenger_user_id:string;
  target_distance_m:number; start_at:string|null;
};
type Pending = {duelId:string; targetDistanceM:number; startedAt:number};

/** The server schedules one start per matched duel. Late lobby snapshots
 * cannot revoke it or supply a different start. Equivalent timestamp formats
 * refer to the same instant. This is not authorization or clock validation. */
export function createDuelStartLatch() {
  const starts = new Map<string, number>();
  const participants = new Map<string, {host:string; challenger:string; distance:number}>();
  return {
    // A finish read may only confirm a race already admitted on this map.
    // Never learn a different pair or a new start from the result overlay.
    matchesStartedRace(row:RaceIdentity):boolean {
      const pair=participants.get(row.id);
      return !!pair && pair.host===row.host_user_id && pair.challenger===row.challenger_user_id &&
        pair.distance===row.target_distance_m && typeof row.start_at==='string' &&
        starts.get(row.id)===Date.parse(row.start_at);
    },
    // Account-scoped via the keyed map screen. Reject contradictory rows
    // before they can alter a latch or retire the only pending finish.
    acceptsIdentity(row:RaceIdentity, pending?:Pending|null):boolean {
      const {id,host_user_id:host,challenger_user_id:challenger,target_distance_m:distance,start_at:start}=row;
      if(typeof id!=='string'||!id.trim()||!isRecordedDistance(distance)||
         typeof host!=='string'||!host.trim()||typeof challenger!=='string'||!challenger.trim()||host===challenger)return false;
      if(start!==null && (typeof start!=='string'||!Number.isFinite(Date.parse(start))))return false;
      if(pending && (pending.duelId!==id || pending.targetDistanceM!==distance ||
         start===null || Date.parse(start)!==pending.startedAt))return false;
      const existing=participants.get(id);
      if(existing)return existing.host===host && existing.challenger===challenger && existing.distance===distance;
      participants.set(id,{host,challenger,distance});
      return true;
    },
    accept(duelId: string, startAt: string | null): boolean {
      const previous = starts.get(duelId);
      if (startAt === null) return previous === undefined;
      const stamp = Date.parse(startAt);
      if (!Number.isFinite(stamp)) return false;
      if (previous !== undefined) return previous === stamp;
      starts.set(duelId, stamp);
      return true;
    },
  };
}

/** Reuse the existing late-recovery window at both countdown admission and
 * GO. Future scheduled starts are allowed; exactly 10 seconds late is not.
 * This is a client recovery cutoff, not a clock synchronization guarantee. */
export function isDuelStartRecoverable(startsAt: number, nowMs: number): boolean {
  return Number.isFinite(startsAt) && Number.isFinite(nowMs) && startsAt > nowMs - 10_000;
}

// Store one confirmed start per login, including across a trip to rankings
// to recheck 60 m support. Monotonic times are only valid in this WebView.
const windows = new WeakMap<AbortSignal, ReturnType<typeof createStartWindow>>();

export function duelStartWindowFor(session?: AbortSignal) {
  if (!session) return createStartWindow();
  let current = windows.get(session);
  if (!current) {
    current = createStartWindow(session);
    windows.set(session, current);
  }
  return current;
}

function createStartWindow(session?: AbortSignal) {
  type Start = {
    duelId: string; serverStart: number; deadline: number; clockEpochOffsetMs: number;
    measurementStartedAt: number; usesDeviceClock: boolean;
  };
  let first: Start | undefined;
  let lastMono = 0;
  let closed = false;
  function expired(wall: number, mono: number) {
    if (!first) return false;
    closed ||= !!session?.aborted || mono < lastMono ||
      duelClockDiscontinuous(first.clockEpochOffsetMs, wall, mono) ||
      !isDuelStartRecoverable(first.deadline, mono);
    lastMono = mono;
    return closed;
  }
  return {
    expired,
    observe(duelId: string, serverStart: number, calibratedDeadline: number | null,
            localNow: number, monoNow: number) {
      if (!first || first.duelId !== duelId) {
        const deadline = calibratedDeadline ?? (monoNow + (serverStart - localNow));
        first = {
          duelId, serverStart, deadline, clockEpochOffsetMs: localNow - monoNow,
          measurementStartedAt: calibratedDeadline === null ? serverStart : localNow + (deadline - monoNow),
          usesDeviceClock: calibratedDeadline === null,
        };
        lastMono = monoNow;
        closed = false;
      }
      // A late response cannot replace the initial calibration, or give a
      // missed start a second chance after the device clock moves back.
      return { ...first, eligible: first.serverStart === serverStart && !expired(localNow, monoNow) };
    },
  };
}
