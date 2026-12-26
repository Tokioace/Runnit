import {createContext, createElement, useLayoutEffect, useMemo, type ReactNode} from 'react';
import {isRunnerImage, matchesArt, profileLook, type Look} from './settings.ts';

// Retain one portrait already drawn by the authenticated Home or Profile
// screen. No renderer, storage write or data shared between app instances.
export function portraitSession(owner:string, signal:AbortSignal){
  const key='runnit:street:v1:'+JSON.stringify([owner,'runner']);
  const listeners=new Set<()=>void>();
  let entry:{look:Look;src:string}|undefined;
  let revision=0;
  let active=false;
  function clear(){
    revision++;
    if(!entry)return;
    entry=undefined;
    listeners.forEach(update=>update());
  }
  function leave(){active=false;clear();}
  function resume(){active=!signal.aborted;}
  function storage(event:StorageEvent){
    if(event.key===null||event.key===key)clear();
  }
  return {
    mount(page:Window){
      resume();
      signal.addEventListener('abort',leave);
      page.addEventListener('pagehide',leave);
      page.addEventListener('pageshow',resume);
      page.addEventListener('runnit:outfit',clear);
      page.addEventListener('storage',storage);
      return ()=>{
        signal.removeEventListener('abort',leave);
        page.removeEventListener('pagehide',leave);
        page.removeEventListener('pageshow',resume);
        page.removeEventListener('runnit:outfit',clear);
        page.removeEventListener('storage',storage);
        leave();
      };
    },
    subscribe(update:()=>void){
      listeners.add(update);
      return ()=>{listeners.delete(update);};
    },
    // A late GPU readback must not repopulate an invalidated session,
    // even if the same account and outfit have subsequently returned.
    prepare(userId:string|undefined,look:Look){
      if(!active||userId!==owner||signal.aborted)return;
      const ticket=revision;
      return (src:string)=>{
        if(ticket!==revision||!active||signal.aborted||!isRunnerImage(src))return;
        if(!matchesArt(look,profileLook(owner),null))return;
        entry={look:{...look},src};
        listeners.forEach(update=>update());
      };
    },
    read(userId:string|undefined,look:Look){
      if(active&&!signal.aborted&&userId===owner&&entry&&matchesArt(look,entry.look,null))return entry.src;
    },
  };
}

export const PortraitContext=createContext<ReturnType<typeof portraitSession>|undefined>(undefined);

export function PortraitProvider({owner,signal,children}:{owner?:string;signal?:AbortSignal;children:ReactNode}){
  const session=useMemo(()=>owner&&signal?portraitSession(owner,signal):undefined,[owner,signal]);
  useLayoutEffect(()=>session?.mount(window),[session]);
  return createElement(PortraitContext.Provider,{value:session},children);
}
