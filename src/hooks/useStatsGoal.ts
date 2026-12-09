import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { createStatsGoalRequests } from '../lib/statsGoalRequests';
import { withRequestDeadline } from '../lib/requestDeadline';

const DEFAULT_GOAL_M = 1000;
const ALLOWED_GOALS_M = [1000,3000,5000,10000] as const;

export function useStatsGoal(userId:string|null|undefined) {
  const [goalM,setGoalM] = useState<number>(DEFAULT_GOAL_M);
  const [loading,setLoading] = useState(Boolean(userId));
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState<string|null>(null);
  const [revision,setRevision] = useState(0);
  const requests=useRef(createStatsGoalRequests());
  useLayoutEffect(()=>{
    const gate=requests.current;
    gate.open();
    setGoalM(DEFAULT_GOAL_M);setLoading(Boolean(userId));setSaving(false);setError(null);
    return()=>gate.close();
  },[userId]);
  const refresh=useCallback(()=>{
    if(requests.current.canRefresh())setRevision(n=>n+1);
  },[]);
  useEffect(()=>{
    if(!userId)return;
    const read=requests.current.beginRead();
    if(!read)return;
    let active=true;
    const controller=new AbortController();
    const current=()=>active&&read.current();
    setLoading(true);
    setError(null);
    (async()=>{
      const response=await withRequestDeadline(signal=>supabase.from('runner_stats_preferences')
        .select('user_id,weekly_distance_goal_m')
        .eq('user_id',userId).abortSignal(signal).maybeSingle(),15000,controller.signal);
      if(!current())return;
      if(response.error){
        setError('Das Wochenziel konnte nicht aus Supabase geladen werden.');
      }else if(response.data===null){
        // A confirmed missing preference uses the existing schema default.
        setGoalM(DEFAULT_GOAL_M);
      }else {
        const saved=response.data?.weekly_distance_goal_m;
        if(response.data?.user_id!==userId||typeof saved!=='number'||!ALLOWED_GOALS_M.includes(saved as typeof ALLOWED_GOALS_M[number]))throw new Error('Invalid weekly goal response');
        setGoalM(saved);
      }
    })().catch(()=>{
      if(current())setError('Das Wochenziel konnte nicht geladen werden.');
    }).finally(()=>{
      if(current()){read.finish();setLoading(false);}
    });
    return()=>{active=false;read.finish();controller.abort();};
  },[userId,revision]);
  const save=useCallback(async(next:number):Promise<boolean>=>{
    if(!userId || !ALLOWED_GOALS_M.includes(next as typeof ALLOWED_GOALS_M[number]))return false;
    const write=requests.current.beginSave();
    if(!write)return false;
    setSaving(true);setError(null);
    try {
      // Assimilate the PostgREST thenable once: observing it twice could dispatch two writes.
      const pending=Promise.resolve(supabase.from('runner_stats_preferences')
        .upsert({user_id:userId,weekly_distance_goal_m:next},{onConflict:'user_id'})
        .select('user_id,weekly_distance_goal_m').single());
      // Deadline observes settlement only. Do not abort or unlock an uncertain write.
      void withRequestDeadline(()=>pending.then(()=>undefined,()=>undefined),15000).catch(()=>{
        if(write.current())setError('Speicherbestätigung steht noch aus. Weitere Änderungen sind gesperrt.');
      });
      const result=await pending;
      if(!write.current())return false;
      if(result.error || result.data?.user_id!==userId || result.data?.weekly_distance_goal_m!==next)throw result.error||new Error('Unexpected saved goal');
      setGoalM(next);
      setError(null);
      return true;
    } catch {
      if(write.current())setError('Speichern des Wochenziels konnte nicht bestätigt werden. Bitte lade die Daten erneut.');
      return false;
    } finally {
      if(write.current()){write.finish();setSaving(false);}
    }
  },[userId]);
  useEffect(()=>{
    if(!userId)return;
    const onFocus=()=>{if(document.visibilityState==='visible')refresh();};
    window.addEventListener('focus',onFocus);
    window.addEventListener('online',onFocus);
    document.addEventListener('visibilitychange',onFocus);
    return()=>{
      window.removeEventListener('focus',onFocus);
      window.removeEventListener('online',onFocus);
      document.removeEventListener('visibilitychange',onFocus);
    };
  },[userId,refresh]);
  return {goalM,loading,saving,error,refresh,save};
}
