import {useLayoutEffect, useRef, useState, type RefObject} from 'react';
import {createCatalogueAttempts} from './catalogueAttempts.ts';
import {choices, type Look} from '../settings';
import {creatorOptions} from '../creatorChoices.ts';
import type {Capture} from './Studio';
import type {AthleteCataloguePart} from './studioView.ts';

const keys=Object.keys(choices) as (keyof Look)[];

function candidate(field:AthleteCataloguePart,look:Look,index:number) {
  const item={...look,[field]:index};
  // Only the preview tile reveals the face beneath the eyewear.
  if(field==='face')item.accessory=1;
  return item;
}

function photoKey(field:AthleteCataloguePart,look:Look,index:number) {
  // Even the portrait shows part of the shoulders. Cache the exact look
  // we render, including the candidate rather than the currently worn cut.
  const item=candidate(field,look,index);
  return [field,...keys.map(key=>item[key])].join('-');
}

// At most one small readback per idle interval. Keep the numbered buttons
// for unsupported hardware, context loss and uncached items.
export function useCatalogue(
  field:keyof Look, look:Look, active:boolean, strip:RefObject<HTMLDivElement>, studio:RefObject<Capture>, covered:boolean
){
  const cache=useRef(new Map<string,string>());
  const [,refresh]=useState(0);
  const part=field==='accessory'||field==='hair'||field==='face'||field==='build'||
    field==='top'||field==='legs'||field==='shoes'?field:null;
  // Selecting a variant only changes which tile to prioritize. All
  // candidates in this rail override that field, so keep a pending read.
  const options=creatorOptions(look.model,field);
  const railKey=part?photoKey(part,look,options[0]):null;
  const selected=useRef(look);
  const wake=useRef<()=>void>();
  useLayoutEffect(()=>{
    selected.current=look;
    wake.current?.();
  },[look]);
  useLayoutEffect(()=>{
    const rail=strip.current;
    if(!active){cache.current.clear();return;}
    if(covered||!part||!rail)return;
    const loaded=cache.current;
    let timer:number|undefined, idle:number|undefined;
    let pending=false, visible=false, stopped=false;
    let idleLimit=0;
    let attempts=createCatalogueAttempts();
    function wakeRail(){
      // A new selection, scroll or return from the background can retry.
      // An older transfer must not consume this new set of attempts.
      attempts=createCatalogueAttempts();
      schedule();
    }
    function onVisibilityChange(event:Event){
      // iOS can resume the app without changing WebView visibility.
      if(event.target===document&&!document.hidden)wakeRail();
    }
    function schedule(){
      if(stopped||pending||!visible||timer!==undefined||idle!==undefined||document.hidden)return;
      timer=window.setTimeout(()=>{
        timer=undefined;
        if(typeof requestIdleCallback==='function'){
          // Several short callbacks may all run before their own timeout.
          // Share one deadline per attempt so a busy rail still progresses.
          const now=performance.now();
          if(!idleLimit)idleLimit=now+480;
          idle=requestIdleCallback(deadline=>{
            idle=undefined;
            if(!deadline.didTimeout&&deadline.timeRemaining()<6&&performance.now()<idleLimit){
              schedule();return;
            }
            idleLimit=0;
            develop();
          },{timeout:Math.max(1,Math.ceil(idleLimit-now))});
        }else develop();
      },55);
    }
    async function develop(){
      if(stopped||!visible||document.hidden)return;
      if(!studio.current?.ready()){schedule();return;}
      // Read the current scroll position at capture time. Do not generate
      // an entire hidden rail on load or when the user changes category.
      const look=selected.current;
      // Prioritise by physical slot, but pass the unchanged appearance ID
      // to the cache and the studio. A legacy choice may have no slot.
      const current=options.indexOf(look[part]);
      const ordered=Array.from(rail.children).map((child,slot)=>({node:child as HTMLElement,slot,index:options[slot]}))
        .filter(({node,index,slot})=>{
          if(loaded.has(photoKey(part,look,index)))return false;
          const y=node.offsetTop-rail.scrollTop;
          return slot===current || (y<rail.clientHeight && y+node.offsetHeight>0);
        }).sort((a,b)=>Math.abs(a.slot-current)-Math.abs(b.slot-current));
      const batch=attempts;
      const indices=ordered.map(entry=>entry.index);
      const index=batch.next(indices);
      if(index===undefined)return;
      pending=true;
      const item=candidate(part,look,index);
      const image=await studio.current.sample(part,item);
      pending=false;
      if(stopped)return;
      batch.complete(index,!!image);
      if(!image){
        if(batch!==attempts||batch.next(indices)!==undefined)schedule();
        return;
      }
      if(loaded.size>=40)loaded.delete(loaded.keys().next().value);
      loaded.set(photoKey(part,look,index),image);
      refresh(n=>n+1);
      schedule();
    }
    const visibility=new IntersectionObserver(entries=>{
      // The one observed rail can leave and return in the same batch.
      const current=entries[entries.length-1];
      if(!current||stopped)return;
      const wasVisible=visible;
      visible=current.isIntersecting;
      if(visible&&!wasVisible)wakeRail();
    });
    wake.current=wakeRail;
    visibility.observe(rail);
    const size=new ResizeObserver(schedule);
    size.observe(rail);
    rail.addEventListener('scroll',wakeRail);
    document.addEventListener('visibilitychange',onVisibilityChange);
    document.addEventListener('resume',onVisibilityChange);
    return ()=>{
      stopped=true;
      wake.current=undefined;
      visibility.disconnect();
      size.disconnect();
      rail.removeEventListener('scroll',wakeRail);
      document.removeEventListener('visibilitychange',onVisibilityChange);
      document.removeEventListener('resume',onVisibilityChange);
      clearTimeout(timer);
      if(idle!==undefined)cancelIdleCallback(idle);
    };
  },[active,part,railKey,strip,studio,covered,options]);
  return part&&active?options.map(index=>cache.current.get(photoKey(part,look,index))):[];
}
