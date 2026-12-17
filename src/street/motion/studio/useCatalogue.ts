import {useEffect, useRef, useState, type RefObject} from 'react';
import {choices, type Look} from '../settings';
import type {Capture} from './Studio';
import {teamModel} from './teamLook.ts';
import type {CataloguePart} from './renderer';

function photoKey(field:CataloguePart,look:Look,index:number) {
  if(field==='face'||field==='hair'||field==='accessory'){
    const face=field==='face'?index:look.face;
    const hair=field==='hair'?index:look.hair;
    const accessory=field==='accessory'?index:field==='face'?1:look.accessory;
    // Team portraits also show the shoulders. Keep them separate from
    // the modular catalogue even if the same head and dyes are selected.
    if(teamModel(look)!==undefined){
      return ['team',field,look.model,face,hair,accessory,look.tint,look.skin,look.accent,look.fabric].join('-');
    }
    // All three portrait crops include part of the build-dependent neck.
    return [field,look.model,look.build,face,hair,accessory,look.tint,look.skin,look.accent].join('-');
  }
  return [field,index,look.model,look.build,look.fabric,look.accent].join('-');
}

// At most one small readback per idle interval. Keep the existing neutral
// catalogue for unsupported hardware, context loss and uncached items.
export function useCatalogue(
  field:keyof Look, look:Look, active:boolean, strip:RefObject<HTMLDivElement>, studio:RefObject<Capture>, covered:boolean
){
  const cache=useRef(new Map<string,string>());
  const [,refresh]=useState(0);
  const team=teamModel(look)!==undefined;
  const part=field==='accessory'||field==='hair'||field==='face'||
    (!team&&(field==='top'||field==='legs'||field==='shoes'))?field:null;
  useEffect(()=>{
    const rail=strip.current;
    if(!active){cache.current.clear();return;}
    if(covered||!part||!rail)return;
    const loaded=cache.current;
    let timer:number|undefined, idle:number|undefined;
    let pending=false, visible=false, stopped=false;
    let resumed=false;
    function onVisibilityChange(){
      // A suspended frame can time out immediately after the tab resumes.
      // Remember that wakeup only for the in-flight transfer.
      if(pending&&!document.hidden)resumed=true;
      schedule();
    }
    function schedule(){
      if(stopped||pending||!visible||timer!==undefined||idle!==undefined||document.hidden)return;
      timer=window.setTimeout(()=>{
        timer=undefined;
        if(typeof requestIdleCallback==='function'){
          idle=requestIdleCallback(deadline=>{
            idle=undefined;
            if(!deadline.didTimeout&&deadline.timeRemaining()<6){schedule();return;}
            develop();
          },{timeout:480});
        }else develop();
      },55);
    }
    async function develop(){
      if(stopped||!visible||document.hidden)return;
      if(!studio.current?.ready()){schedule();return;}
      // Read the current scroll position at capture time. Do not generate
      // an entire hidden rail on load or when the user changes category.
      const current=look[part];
      const next=Array.from(rail.children).map((child,index)=>({node:child as HTMLElement,index}))
        .filter(({node,index})=>{
          // Skip unsupported cuts here. A missing image inside develop()
          // represents a failed transfer and would stop the whole rail.
          if(team&&teamModel({...look,[part]:index})===undefined)return false;
          if(loaded.has(photoKey(part,look,index)))return false;
          const y=node.offsetTop-rail.scrollTop;
          return index===current || (y<rail.clientHeight && y+node.offsetHeight>0);
        }).sort((a,b)=>Math.abs(a.index-current)-Math.abs(b.index-current))[0];
      if(!next)return;
      pending=true;
      resumed=false;
      const item={...look,[part]:next.index};
      // Make the facial geometry readable without removing the athlete's visor.
      if(part==='face')item.accessory=1;
      const image=await studio.current.sample(part,item);
      pending=false;
      if(stopped)return;
      if(!image){
        if(resumed)schedule();
        return;
      }
      if(loaded.size>=40)loaded.delete(loaded.keys().next().value);
      loaded.set(photoKey(part,look,next.index),image);
      refresh(n=>n+1);
      schedule();
    }
    const visibility=new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting;
      schedule();
    });
    visibility.observe(rail);
    const size=new ResizeObserver(schedule);
    size.observe(rail);
    rail.addEventListener('scroll',schedule);
    document.addEventListener('visibilitychange',onVisibilityChange);
    return ()=>{
      stopped=true;
      visibility.disconnect();
      size.disconnect();
      rail.removeEventListener('scroll',schedule);
      document.removeEventListener('visibilitychange',onVisibilityChange);
      clearTimeout(timer);
      if(idle!==undefined)cancelIdleCallback(idle);
    };
  },[active,part,look,strip,studio,covered,team]);
  return part&&active?choices[part].map((_,index)=>cache.current.get(photoKey(part,look,index))):[];
}
