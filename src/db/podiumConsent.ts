import type { SupabaseClient } from '@supabase/supabase-js';
import { matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withConsentWrite } from '../lib/rankingPrivacy.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { matchesArt, parseLook, readPref, type Look } from '../street/motion/settings.ts';
import { decodePodiumLook, encodePodiumLook } from './sprintPages.ts';

// The Creator displays a default kit even on a fresh install. Only a
// complete, explicit save for this account is eligible for publication.
export function devicePodiumLook(userId:string):Look|undefined {
  try {
    const raw=JSON.parse(readPref(userId,'runner') || 'null');
    const look=parseLook(raw);
    if (matchesArt(look,raw,null)) return look;
  } catch { /* Leave damaged preferences untouched. */ }
}

export type PodiumChange={action:'remove'}|{action:'share';look:Look};
type Scope={userId:string;session:AbortSignal;screen:AbortSignal;assertCurrent:()=>void};
const failed=()=>new Error('Podest-Freigabe nicht bestätigt.');

// Reads die with the screen. A dispatched write keeps the session's shared
// consent lock until settlement, even if navigation closes the form.
export async function requestPodiumLook(client:Pick<SupabaseClient,'auth'|'rpc'>,
  {userId,session,screen,assertCurrent}:Scope,command:PodiumChange|{action:'read'}) {
  const {action}=command;
  if (!userId || !session || !screen || !['read','share','remove'].includes(action)) throw failed();
  const snapshot=command.action==='share'?encodePodiumLook(command.look):null;
  const run=()=>withRequestDeadline(async signal=>{
    function check(){
      assertCurrent();
      if (session.aborted || screen.aborted || signal.aborted) throw failed();
    }
    async function bearer(){
      check();
      const {data,error}=await client.auth.getSession();
      check();
      const active=data.session;
      if (error || active?.user.id!==userId || !matchesRaceSession(session,active) ||
        typeof active.expires_at!=='number' || !Number.isFinite(active.expires_at) || active.expires_at*1000<=Date.now()) throw failed();
      return active.access_token;
    }
    const token=await bearer();
    check();
    const proof=await client.auth.getUser(token);
    if (proof.error || proof.data.user?.id!==userId || token!==await bearer()) throw failed();
    check();
    if (snapshot && !matchesArt(decodePodiumLook(snapshot)!,devicePodiumLook(userId),null)) throw failed();
    const {data,error,status}=await client.rpc('runnit_podium_look',{
      p_user_id:userId,p_action:action,p_look:snapshot,
    }).setHeader('Authorization','Bearer '+token).abortSignal(signal);
    if (error!==null || status!==200 || !data || Object.keys(data).join()!=='look' || token!==await bearer())
      throw failed();
    check();
    const look=decodePodiumLook(data.look);
    if (action==='remove' && data.look!==null) throw failed();
    if (snapshot && (!look || !snapshot.every((n,i)=>data.look[i]===n))) throw failed();
    return look;
  },15000,action==='read'?screen:session);
  return action==='read'?run():withConsentWrite(session,run);
}
