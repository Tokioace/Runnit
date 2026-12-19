import { isRecordedDistance } from './sprintDistance.ts';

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
