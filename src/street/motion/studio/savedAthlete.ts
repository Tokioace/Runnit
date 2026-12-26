import {profileBody,type Look} from '../settings'
import {openTrackAthlete} from './teamStadium'

// Only the saved body selection can change the athlete. Garments,
// accessories and palettes are part of the same fitted draw.
export function openSavedAthlete(canvas:HTMLCanvasElement,look:Look,request:AbortController){
  return openTrackAthlete(canvas,look,profileBody(look),request.signal)
}
