import { useLayoutEffect, useState, type MouseEvent } from 'react';
import { useLocation } from 'react-router-dom';
import type { SprintDistance } from '../lib/sprintDistance';

type Target = { distance:SprintDistance; ms:number };
export type SelectSolo = (event:MouseEvent<HTMLAnchorElement>,distance:SprintDistance,ms:number)=>void;
type Choice = Target & {
  userId:string; session:AbortSignal; page:'/races'|'/ghost-run'; key?:string;
};
export type SoloComparison = Target & {
  start:(event:MouseEvent<HTMLAnchorElement>)=>void;
  clear:()=>void;
};

export function followsLink(event:MouseEvent<HTMLAnchorElement>) {
  return !event.defaultPrevented && event.button===0 && !event.ctrlKey && !event.metaKey &&
    !event.altKey && !event.shiftKey;
}

// Keep the measurement out of browser history and storage. Only the two
// deliberate link activations can carry it to the next screen.
export function useSoloComparison(user?:{id:string;sessionSignal?:AbortSignal}|null) {
  const {pathname,search,hash,key}=useLocation();
  const [choice,choose]=useState<Choice>();
  const id=user?.id, session=user?.sessionSignal;
  const url=pathname+search+hash;
  const matches=(value?:Choice)=>value && !value.session.aborted && value.session===session &&
    value.userId===id && (!value.key || value.key===key) &&
    url===value.page+'?mode=solo&distance='+value.distance;

  useLayoutEffect(()=>{
    // Bind once at arrival. A second visit, even to the same URL, expires it.
    choose(value=>matches(value) ? {...value,key} : undefined);
  },[url,key,id,session]);
  useLayoutEffect(()=>{
    const clear=()=>choose(undefined);
    session?.addEventListener('abort',clear);
    return ()=>session?.removeEventListener('abort',clear);
  },[session]);

  const select:SelectSolo=(event,distance,ms)=>{
    if(!id || !session || session.aborted || !followsLink(event))return;
    choose({distance,ms,userId:id,session,page:'/races'});
  };
  const comparison:SoloComparison|undefined=choice && matches(choice) ? {
    distance:choice.distance,ms:choice.ms,
    start:event=>{
      if(choice.page==='/races' && !choice.session.aborted && followsLink(event))
        choose({...choice,page:'/ghost-run',key:undefined});
    },
    clear:()=>choose(undefined),
  } : undefined;
  return {select,comparison};
}
