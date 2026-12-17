import { type SprintDistance, isSprintDistance } from './sprintDistance.ts';
import type { ProbeReport } from './nativeSensorProbe';
import { withRequestDeadline } from './requestDeadline.ts';

type Probe = {
 start(): Promise<ProbeReport | 'permission-requested' | 'permission-denied'>;
 arm?(id: string, target: SprintDistance): Promise<ProbeReport>;
 read?(id: string): Promise<ProbeReport>;
 stop(id: string, discardOrientation?: boolean): Promise<ProbeReport>;
};

/** Bounds relative to Web GO, not a calibrated cross-clock offset. */
export type NativeArmTiming = Readonly<{ earliest_offset_ms: number; latest_offset_ms: number }>;
/** Detached terminal snapshot; never a source of official race results. */
export type NativeTerminalResult = {
 report: ProbeReport | null;
 pending: boolean;
 armTiming: NativeArmTiming | null;
 settled: Promise<ProbeReport | null>;
 retireOrientation: () => void;
};

/** Later snapshots must belong to the same armed sprint and time origin.
 * Legacy native builds consistently omit startOffsetMs. */
function continuesArmedSprint(previous: ProbeReport, next: ProbeReport): boolean {
 return !!previous.sprint && !!next.sprint && next.runId === previous.runId &&
   next.sprint.targetM === previous.sprint.targetM &&
   next.sprint.startOffsetMs === previous.sprint.startOffsetMs &&
   next.elapsedMs >= previous.elapsedMs;
}

/** Own one native preparation at a time. Never publish a retired start. */
export function createGhostNativePreparation(probe: Probe, monotonicNow = () => performance.now()) {
 let generation = 0;
 let armIssued = false;
 let armTiming: NativeArmTiming | null = null;
 let reading = false;
 let arming = false;
 let unconfirmedStop: string | null = null;
 let pending: Promise<ProbeReport | null> | null = null;
 let active: ProbeReport | null = null;
 let cleanup: Promise<unknown> | null = null;
 const stop = (id: string, discardOrientation = true) => {
  const task = Promise.resolve().then(() => discardOrientation ? probe.stop(id, true) : probe.stop(id)).catch(() => null);
  cleanup = task;
  void task.then(report => {
   if (cleanup !== task) return;
   cleanup = null;
   if (unconfirmedStop === id && report?.runId === id &&
       ['stopped', 'completed', 'interrupted', 'sensor-error'].includes(report.status)) unconfirmedStop = null;
  });
  return task;
 };
 return {
  current: () => active,
  armTiming: () => armTiming,
  prepare(): Promise<ProbeReport | null> {
   if (pending || cleanup || reading || arming) return Promise.resolve(null);
   if (active) return Promise.resolve(active);
   const token = generation;
   const task = Promise.resolve().then(async () => {
    if (token !== generation) return null;
    // A failed bridge call does not prove that native capture ended.
    // Retry only the owned run's stop, never an ID from a failed reply.
    if (unconfirmedStop) {
     await stop(unconfirmedStop);
     if (unconfirmedStop || token !== generation) return null;
    }
    return probe.start();
   }).then(async result => {
    if (result === null || typeof result === 'string') return null;
    if (token !== generation) {
     unconfirmedStop = result.runId;
     await stop(result.runId);
     return null;
    }
    active = result;
    return result;
   }).catch(() => null);
   pending = task;
   void task.then(() => { if (pending === task) pending = null; });
   return task;
  },
  async arm(target: SprintDistance, webGoMonoMs?: number): Promise<ProbeReport | null> {
   if (!isSprintDistance(target) || armIssued || arming) return null;
   armIssued = true;
   const started = active;
   if (!started || !probe.arm) { this.close(); return null; }
   const token = generation;
   arming = true;
   try {
    const sent = monotonicNow();
    // Bound the bridge reply, not the native operation. iOS serializes
    // arm and stop on the main queue and rejects a retired run ID.
    const result = await withRequestDeadline(() => probe.arm!(started.runId, target));
    const received = monotonicNow();
    if (token !== generation) return null;
    if (result.runId !== started.runId || result.status !== 'running' ||
        result.elapsedMs < started.elapsedMs ||
        (result.sprint?.startOffsetMs !== undefined && result.sprint.startOffsetMs < started.elapsedMs) ||
        result.sprint?.targetM !== target || result.sprint.invalid || result.sprint.finishMs !== null) {
     this.close(); return null;
    }
    if (webGoMonoMs !== undefined && [webGoMonoMs, sent, received].every(Number.isFinite) &&
        webGoMonoMs >= 0 && sent >= webGoMonoMs && received >= sent) {
     armTiming = { earliest_offset_ms: sent - webGoMonoMs, latest_offset_ms: received - webGoMonoMs };
    }
    active = result;
    return result;
   } catch {
    if (token === generation) this.close();
    return null;
   } finally { arming = false; }
  },
  async read(): Promise<ProbeReport | null> {
   const started = active;
   if (reading || !started?.sprint || started.status !== 'running' || !probe.read) return null;
   const token = generation;
   reading = true;
   try {
    // Native read is ID-scoped. Bound the caller, not the bridge operation;
    // a hung read must not permanently prevent the next diagnostic run.
    const result = await withRequestDeadline<ProbeReport>(() => probe.read!(started.runId));
    if (token !== generation) return null;
    if (!continuesArmedSprint(started, result)) { this.close(); return null; }
    active = result;
    return result;
   } catch {
    if (token === generation) this.close();
    return null;
   } finally { reading = false; }
  },
  finish(isCurrent: () => boolean = () => true): NativeTerminalResult {
   const old = active?.sprint ? active : null;
   const timing = armTiming;
   const preparation = pending;
   this.close(!old);
   const final = cleanup;
   // An unconfirmed arm is not evidence. Still wait for the scoped stop
   // (or a retired pending start's cleanup) before declaring it settled.
   const report = !old ? Promise.all([preparation, final]).then(() => null) :
    old.status !== 'running' ? Promise.resolve(old) :
    Promise.resolve(final).then(raw => {
     const next = raw as ProbeReport | null;
     return next && continuesArmedSprint(old, next) && next.status !== 'running' ? next : old;
    });
   let retired = false;
   const result: NativeTerminalResult = {
    report: old, pending: true, armTiming: timing,
    settled: report.then(next => {
     if (next && !retired && isCurrent()) result.report = next;
     return next;
    }).finally(() => { result.pending = false; }),
    retireOrientation() {
     if (retired) return;
     retired = true;
     // Stop is already dispatched by finish. The additional ID-scoped stop
     // discards only this run's detail, even if a successor has started.
     if (old) void Promise.resolve().then(() => probe.stop(old.runId, true)).catch(() => null);
    },
   };
   return result;
  },
  close(discardOrientation = true) {
   armIssued = false;
   armTiming = null;
   generation++;
   const old = active;
   active = null;
   if (old && (arming || old.status === 'running')) unconfirmedStop = old.runId;
   if (old) void stop(old.runId, discardOrientation);
  },
 };
}
