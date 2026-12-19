import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { bindSprintCheck, type SprintPhase } from '../lib/sprintCheckSession';
import { supabase } from '../lib/supabaseClient';

// Keep one request across GPS updates, but dispose it synchronously when
// the draft closes, the distance changes or the signed-in session retires.
export function useSprintCheck(enabled:boolean, session:AbortSignal|undefined, activate:(ok:boolean)=>void,
  draftReady?:()=>boolean) {
  const [phase,setPhase]=useState<SprintPhase>('initial');
  const retry=useRef<()=>void>();
  const {key}=useLocation();
  const guard=useRef(draftReady);
  const draft=!!draftReady;
  useLayoutEffect(()=>{guard.current=draftReady;});
  useLayoutEffect(()=>{
    if(!enabled)return;
    const binding=bindSprintCheck(supabase,session,setPhase,activate,
      draft ? ()=>guard.current?.()===true : undefined);
    retry.current=binding.check;
    return ()=>{
      retry.current=undefined;
      binding.dispose();
    };
  },[enabled,session,key,activate,draft]);
  return {phase,check:()=>retry.current?.()};
}
