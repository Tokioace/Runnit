import type { ProbeReport } from './nativeSensorProbe';
import { withRequestDeadline } from './requestDeadline.ts';

type Probe = {
 start(): Promise<ProbeReport | 'permission-requested' | 'permission-denied'>;
 arm?(id: string, target: 50|75|100): Promise<ProbeReport>;
 read?(id: string): Promise<ProbeReport>;
 stop(id: string): Promise<ProbeReport>;
};

/** Bounds relative to Web GO, not a calibrated cross-clock offset. */
export type NativeArmTiming = Readonly<{ earliest_offset_ms: number; latest_offset_ms: number }>;
/** Detached terminal snapshot; never a source of official race results. */
export type NativeTerminalResult = {
 report: ProbeReport | null;
 pending: boolean;
 armTiming: NativeArmTiming | null;
 settled: Promise<ProbeReport | null>;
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
 let pending: Promise<ProbeReport | null> | null = null;
 let active: ProbeReport | null = null;
 let cleanup: Promise<unknown> | null = null;
 const stop = (id: string) => {
  const task = Promise.resolve().then(() => probe.stop(id)).catch(() => null);
  cleanup = task;
  void task.then(() => { if (cleanup === task) cleanup = null; });
  return task;
 };
 return {
  current: () => active,
  armTiming: () => armTiming,
  prepare(): Promise<ProbeReport | null> {
   if (pending || cleanup || reading || arming) return Promise.resolve(null);
   if (active) return Promise.resolve(active);
   const token = generation;
   const task = Promise.resolve().then(() => token === generation ? probe.start() : null).then(async result => {
    if (result === null || typeof result === 'string') return null;
    if (token !== generation) { await stop(result.runId); return null; }
    active = result;
    return result;
   }).catch(() => null);
   pending = task;
   void task.then(() => { if (pending === task) pending = null; });
   return task;
  },
  async arm(target: 50|75|100, webGoMonoMs?: number): Promise<ProbeReport | null> {
   if (armIssued || arming) return null;
   armIssued = true;
   const started = active;
   if (!started || !probe.arm) { this.close(); return null; }
   const token = generation;
   arming = true;
   try {
    const sent = monotonicNow();
    const result = await probe.arm(started.runId, target);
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
   const read = probe.read;
   if (reading || !started?.sprint || started.status !== 'running' || !read) return null;
   const token = generation;
   reading = true;
   try {
    // Native read is ID-scoped. Bound the caller, not the bridge operation;
    // a hung read must not permanently prevent the next diagnostic run.
    const result = await withRequestDeadline(() => read.call(probe, started.runId));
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
   this.close();
   const final = cleanup;
   // An unconfirmed arm is not evidence. Still wait for the scoped stop
   // (or a retired pending start's cleanup) before declaring it settled.
   const report = !old ? Promise.all([preparation, final]).then(() => null) :
    old.status !== 'running' ? Promise.resolve(old) :
    Promise.resolve(final).then(raw => {
     const next = raw as ProbeReport | null;
     return next && continuesArmedSprint(old, next) && next.status !== 'running' ? next : old;
    });
   const result: NativeTerminalResult = {
    report: old, pending: true, armTiming: timing,
    settled: report.then(next => {
     if (next && isCurrent()) result.report = next;
     return next;
    }).finally(() => { result.pending = false; }),
   };
   return result;
  },
  close() {
   armIssued = false;
   armTiming = null;
   generation++;
   const old = active;
   active = null;
   if (old) void stop(old.runId);
  },
 };
}
