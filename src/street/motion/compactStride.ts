import {matchesArt,teamLook,type Look} from './settings.ts'

// 12 × 8 side views of the same rig. The first 64 frames cover the
// push-off and acceleration. Then one cycle repeats every 3.8 metres.
// Distance is the only input. Pause, reverse seeks and ties stay in sync.
export function compactFrame(m:number){
  if(!Number.isFinite(m)||m<=0)return 0
  if(m<2)return Math.round(m*8)
  if(m<14)return 16+Math.round((m-2)*4)
  return 64+Math.round(((m-14)%3.8)*32/3.8)%32
}

export function compactSheet(look:Look){
  const id=look.model
  if((id!==0&&id!==1)||(look.fabric!==0&&look.fabric!==1))return
  // Never cover a personal outfit with the mascot's default colours.
  if(!matchesArt(look,{...teamLook(id,false),fabric:look.fabric},null))return
  return '/street/replay/'+(id?'zoe':'zak')+'-'+look.fabric+'.webp'
}
