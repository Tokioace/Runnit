import type { ProbeReport } from './nativeSensorProbe';

type Probe = {
 start(): Promise<ProbeReport | 'permission-requested' | 'permission-denied'>;
 arm?(id: string, target: 50|75|100): Promise<ProbeReport>;
 read?(id: string): Promise<ProbeReport>;
 stop(id: string): Promise<ProbeReport>;
};

/** Bounds relative to Web GO, not a calibrated cross-clock offset. */
export type NativeArmTiming = Readonly<{ earliest_offset_ms: number; latest_offset_ms: number }>;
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
    const result = await probe.read(started.runId);
    if (token !== generation) return null;
    if (result.runId !== started.runId || result.sprint?.targetM !== started.sprint.targetM ||
        result.elapsedMs < started.elapsedMs) { this.close(); return null; }
    active = result;
    return result;
   } catch {
    if (token === generation) this.close();
    return null;
   } finally { reading = false; }
  },
  finish(): Promise<ProbeReport | null> {
   const old = active;
   this.close();
   if (!old?.sprint) return Promise.resolve(null);
   const final = cleanup;
   if (old.status !== 'running') return Promise.resolve(old);
   return Promise.resolve(final).then(raw => {
    const result = raw as ProbeReport | null;
    return result && result.runId === old.runId &&
      result.sprint?.targetM === old.sprint?.targetM &&
      result.elapsedMs >= old.elapsedMs && result.status !== 'running' ? result : old;
   });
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
