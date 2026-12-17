import {teamModel,type Look} from '../settings'
import type {TrackAthlete} from './teamStadium'

// Both the existing film stage and the race camera draw in track space.
// Select the exact same renderer as the Creator, including custom colours.
export async function openSavedAthlete(canvas:HTMLCanvasElement,look:Look,request:AbortController):Promise<TrackAthlete|undefined>{
  const id=teamModel(look)
  if(id===undefined){
    const {openProfileAthlete}=await import('./profileStadium')
    if(!request.signal.aborted)return openProfileAthlete(canvas,look,request)
  }else{
    const {openTrackAthlete}=await import('./teamStadium')
    if(!request.signal.aborted)return openTrackAthlete(canvas,look,id,request.signal)
  }
}
