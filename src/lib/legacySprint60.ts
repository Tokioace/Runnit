import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from './requestDeadline.ts';

// The mixed server can upgrade without changing its URL. Resolve the
// contract once before mounting routes. Never switch the rules mid-race,
// infer compatibility from an empty leaderboard or persist a positive result.
declare const __RUNNIT_LEGACY_951__: boolean;
let supported = false;
let admission: Promise<void> | undefined;

export function legacySprint60(distance: number): boolean {
  return typeof __RUNNIT_LEGACY_951__ !== 'undefined' && __RUNNIT_LEGACY_951__ &&
    !supported && distance === 60;
}

export function resolveSprintContract(client: Pick<SupabaseClient,'rpc'>): Promise<void> {
  if (!legacySprint60(60)) return Promise.resolve();
  return admission ??= withRequestDeadline(signal =>
    client.rpc('runnit_sprint_capability', {}).abortSignal(signal), 2000,
  ).then(({data, error, status}) => {
    supported = status === 200 && error === null && data === 'runnit/sprint-60-v1';
  }).catch(() => {
    // Stay usable for local training and existing distances while offline.
    supported = false;
  });
}
