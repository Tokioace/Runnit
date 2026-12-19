import { useRef } from 'react'
import { api, StreetError } from './api'
import type { Point } from './geometry'

type Draft = {name:string;points:Point[];public:boolean;parent?:string}

// Keep one intent in memory for the mounted editor or selected track.
// Going straight to the start vs. viewing details is not a course change.
export function useRouteSave(ownerId?:string){
  const pending=useRef<{version:string;nonce:string}>()
  return async (draft:Draft, signal:AbortSignal)=>{
    if(!ownerId)throw new Error('Melde dich zum Speichern erneut an.')
    const name=draft.name.trim()
    const version=JSON.stringify([ownerId,name,draft.public,draft.parent,draft.points])
    if(pending.current?.version!==version)pending.current={version,nonce:crypto.randomUUID()}
    try{
      const answer=await api<{id:string}>('routes.save',{
        ...draft,name,ownerId,nonce:pending.current.nonce,
      },signal)
      if(!answer?.id)throw new Error('Bestätigung fehlt.')
      return answer
    }catch(error){
      if(signal.aborted||(error instanceof StreetError && error.status>=400 && error.status<500))throw error
      throw new Error('Bestätigung fehlt. Speichere dieselbe Strecke erneut oder prüfe „Meine Strecken“.')
    }
  }
}
