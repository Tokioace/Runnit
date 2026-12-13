import { initialLook, type Look } from '../motion/settings.ts'

// One costume per fictional runner for portrait renders and stadium playback.
function kit(model:number,skin:number,hair:number,tint:number,accessory:number,fabric:number,accent:number,top:number):Look {
  return {...initialLook,model,skin,hair,tint,accessory,fabric,accent,top,face:skin%3}
}
export const cityLooks:Record<string,Look>={
  JonasM:kit(0,2,6,0,0,1,1,3),
  TimK:  kit(0,4,4,1,5,3,2,0),
  ElenaR:kit(1,3,5,1,4,3,3,4),
  MaiS:  kit(1,1,2,0,0,2,5,0),
  LeoB:  kit(0,0,1,3,2,0,4,5),
  NiaK:  kit(1,5,0,1,5,1,1,4),
  AlexJ: kit(0,3,3,0,1,4,0,3),
}
