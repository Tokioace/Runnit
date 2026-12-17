import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from './requestDeadline.ts';

// The mixed server can upgrade without changing its URL. Resolve the
// contract before mounting routes, then allow a scoped rankings retry. Never switch the rules mid-race,
// infer compatibility from an empty leaderboard or persist a positive result.
declare const __RUNNIT_LEGACY_951__: boolean;
let supported = false;
let admission: Promise<void> | undefined;

export function legacySprint60(distance: number): boolean {
  return typeof __RUNNIT_LEGACY_951__ !== 'undefined' && __RUNNIT_LEGACY_951__ &&
    !supported && distance === 60;
}

type SprintClient = Pick<SupabaseClient,'rpc'>;

async function confirmed(client:SprintClient, parent?:AbortSignal) {
  try {
    const {data,error,status}=await withRequestDeadline(signal =>
      client.rpc('runnit_sprint_capability', {}).abortSignal(signal), 2000, parent);
    return status===200 && error===null && data==='runnit/sprint-60-v1';
  } catch {
    return false;
  }
}

export function resolveSprintContract(client:SprintClient):Promise<void> {
  if (!legacySprint60(60)) return Promise.resolve();
  return admission ??= confirmed(client).then(ok=>{if(ok)supported=true;});
}

// The only live transition is from unconfirmed to available while still
// on the 60 m rankings. A late reply must never change an active race.
export async function recheckSprintContract(client:SprintClient, signal:AbortSignal, current:()=>boolean) {
  if (signal.aborted || !current() || !legacySprint60(60)) return false;
  if (!await confirmed(client,signal) || signal.aborted || !current()) return false;
  supported=true;
  return true;
}
