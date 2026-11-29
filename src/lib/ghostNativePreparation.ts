import type { ProbeReport } from './nativeSensorProbe';

type Probe = {
 start(): Promise<ProbeReport | 'permission-requested' | 'permission-denied'>;
 stop(id: string): Promise<ProbeReport>;
};

/** Own one native preparation at a time. Never publish a retired start. */
export function createGhostNativePreparation(probe: Probe) {
 let generation = 0;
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
  prepare(): Promise<ProbeReport | null> {
   if (pending || cleanup) return Promise.resolve(null);
   if (active) return Promise.resolve(active);
   const token = generation;
   const task = Promise.resolve().then(() => probe.start()).then(async result => {
    if (typeof result === 'string') return null;
    if (token !== generation) { await stop(result.runId); return null; }
    active = result;
    return result;
   }).catch(() => null);
   pending = task;
   void task.then(() => { if (pending === task) pending = null; });
   return task;
  },
  close() {
   generation++;
   const old = active;
   active = null;
   if (old) void stop(old.runId);
  },
 };
}
