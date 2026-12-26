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

// Sole anchors in 128 px sheet cells, averaged across the two kits.
// Keep only support frames shared by both rigs. At launch the lowest
// pixels are fingers, so follow the front shoe until the hands lift.
type Sole = readonly [number,number]
const support:Partial<Record<number,Sole>>={
  0:[59,118],1:[52,117],2:[45,117],3:[38,116],
  10:[50,119],11:[44,119],12:[39,118],13:[33,118],
  19:[51,118],20:[41,117],
  25:[59,120],26:[44,119],27:[33,118],
  32:[59,119],33:[46,118],34:[34,117],
  39:[60,120],40:[46,119],41:[35,118],
  46:[68,119],47:[52,118],48:[41,117],
  54:[58,120],55:[45,119],56:[34,118],
  61:[69,119],62:[52,118],63:[42,117],
  74:[66,120],75:[58,120],76:[51,119],77:[47,119],78:[41,118],79:[36,118],
  90:[68,119],91:[60,119],92:[53,118],93:[49,118],94:[44,117],95:[38,117],
}
// The two fixed 384 px illustrations are framed separately. Their
// anchors must never turn into extra ground contacts during playback.
const poses:Record<'ghost'|'self',Sole>={ghost:[79,114],self:[32,108.5]}
export function compactContact(frame:number,stillLane?:'ghost'|'self'){
  return stillLane?poses[stillLane]:support[frame]
}

export function compactSheet(look:Look){
  const id=look.model
  if((id!==0&&id!==1)||(look.fabric!==0&&look.fabric!==1))return
  // Never cover a personal outfit with the mascot's default colours.
  if(!matchesArt(look,{...teamLook(id,false),fabric:look.fabric},null))return
  return '/street/replay/'+(id?'zoe':'zak')+'-'+look.fabric+'.webp'
}
