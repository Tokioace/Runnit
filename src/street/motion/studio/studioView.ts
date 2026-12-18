import type { Frame } from '../Runner';

export type StudioFrame=Frame|'welcome';
export type CataloguePart='face'|'top'|'legs'|'shoes'|'hair'|'accessory';
export type AthleteCataloguePart=CataloguePart|'build';

// The portrait viewer only wakes for the first blink in this cycle.
export const blinkOnset=3.2;
export const blinkSpan=.232;

// Only the hair and dye tools turn the head to show a tie or fade.
// Saved images and the face inspector always use the same front view.
export function studioAngle(frame:StudioFrame,hair?:number){
  if(frame==='welcome')return .61;
  if(frame==='shoes')return -1.48;
  if(frame==='portrait'&&hair!==undefined){
    if(hair===6)return -1.26;
    if(hair===2||hair===5)return -.93;
    return -.67;
  }
  return frame==='head'||frame==='portrait'?-.39:-.55;
}
