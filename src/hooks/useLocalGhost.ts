import { useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { getSprintGhost, ghostKey, sameSprintGhost, type GhostScope } from '../lib/sprintGhost'
import type { SprintDistance } from '../lib/sprintDistance'
import { subscribeVisibleRefresh } from '../lib/visibleRefresh'

// The local training ghost can change in another tab without a server
// event. Refresh only the matching record and never cache it across owners.
export function useLocalGhost(userId:string|undefined,distance:SprintDistance,scope:GhostScope,session?:AbortSignal){
  const [revision,update] = useState(0)
  const refresh=useCallback(()=>update(n=>n+1),[])
  useLayoutEffect(()=>{
    if(!userId)return
    const key=ghostKey(userId,distance,scope)
    const changed=(e:StorageEvent)=>{
      if(e.key===null||e.key===key)refresh()
    }
    // A frozen page can miss a storage event for a replaced or deleted run.
    const restore=(e:PageTransitionEvent)=>{if(e.persisted)refresh()}
    window.addEventListener('pageshow',restore)
    const stop=subscribeVisibleRefresh(refresh,window,document)
    session?.addEventListener('abort',refresh)
    window.addEventListener('storage',changed)
    return ()=>{
      stop()
      window.removeEventListener('pageshow',restore)
      session?.removeEventListener('abort',refresh)
      window.removeEventListener('storage',changed)
    }
  },[userId,distance,scope,session,refresh])
  const run=useMemo(()=>userId && !session?.aborted ? getSprintGhost(userId,distance,scope) : null,
    [userId,distance,scope,session,revision])
  const verify=useCallback(()=>{
    if(!userId||!run||session?.aborted)return false
    if(sameSprintGhost(run,getSprintGhost(userId,distance,scope)))return true
    refresh()
    return false
  },[userId,distance,scope,session,run,refresh])
  return {run,verify,refresh}
}
