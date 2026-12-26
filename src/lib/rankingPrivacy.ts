import { requestedSprint, type SprintDistance } from './sprintDistance.ts';

export const dnaTabs = [['dna','Runner DNA'],['form','Form'],['history','Verlauf'],['awards','Belohnungen']] as const;
type Tab = typeof dnaTabs[number][0];

export function rankingPrivacy(distance:SprintDistance, tab?:Tab) {
  return '/profile?classic=1&privacy=ranking&distance='+distance+(tab?'&from=dna&tab='+tab:'');
}

// Never replay a supplied return URL or forward selected runners, invites or tokens.
export function privacyReturn(query:URLSearchParams) {
  const distance = requestedSprint(query.toString());
  if (query.getAll('distance').length!==1 || String(distance)!==query.get('distance')) {
    return {href:'/leaderboard', label:'Zur Rangliste'};
  }
  const tab = dnaTabs.find(([id])=>id===query.get('tab'))?.[0];
  if (query.get('from')==='dna' && tab && ['from','tab'].every(key=>query.getAll(key).length===1)) {
    return {href:'/dna?distance='+distance+'&tab='+tab, label:'Zur Runner DNA · '+distance+' m'};
  }
  return {href:'/leaderboard?distance='+distance, label:'Zur Rangliste · '+distance+' m'};
}

// Navigation can unmount the saving screen before Supabase answers. Share only
// the lifetime of the bounded write, never its result or the runner's identity.
const writes = new WeakMap<AbortSignal, Promise<void>>();

export function pendingConsentWrite(session?: AbortSignal) {
  return session && writes.get(session);
}

export async function withConsentWrite<T>(session: AbortSignal | undefined, update: () => Promise<T>): Promise<T> {
  if (!session) return update();
  if (session.aborted || writes.has(session)) throw new Error('Consent change unavailable');
  let release!: () => void;
  const done = new Promise<void>(resolve => { release = resolve; });
  writes.set(session, done);
  try {
    return await update();
  } finally {
    writes.delete(session);
    release();
  }
}
