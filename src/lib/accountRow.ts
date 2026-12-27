import type { SupabaseClient } from '@supabase/supabase-js';
import { matchesRaceSession } from './authSessionLifetime.ts';

// PostgREST otherwise asks the SDK for the *latest* bearer when the
// request starts. Bind the write to the login that opened the form.
// RLS and server-side JWT verification remain authoritative.
export async function accountRow(client: Pick<SupabaseClient,'auth'|'from'>, userId:string,
  session:AbortSignal|undefined, signal:AbortSignal) {
  const changed = () => new Error('Deine Anmeldung hat sich geändert. Bitte öffne dein Profil erneut.');
  if (!session || session.aborted || signal.aborted) throw changed();
  const {data,error} = await client.auth.getSession();
  const current = data.session;
  if (signal.aborted || error || current?.user.id !== userId || !matchesRaceSession(session,current)) throw changed();
  const bearer = 'Bearer '+current.access_token;
  return (patch: {username:string}|{leaderboard_opt_in:boolean}) => {
    if (session.aborted || signal.aborted) throw changed();
    return client.from('users').update(patch).eq('id',userId).setHeader('Authorization',bearer);
  };
}
