import { Crown, Flag, Footprints, Medal, Route, Star, Swords, Timer, Trophy } from 'lucide-react'
import { readPref } from '../motion/settings'

export type Award = {id:string; name:string; description:string; earned:boolean; xp:number}
const symbols = new Map<string,typeof Medal>([
  ['first-duel',Swords],['first-ghost',Timer],['triple-distance',Flag],
  ['first-win',Crown],['record',Trophy],['steady',Footprints],['route',Route],
])

// A preference may nominate a medal, but only the latest profile can award one.
export function pinnedAward(userId:string|undefined, medals?:Award[], sessionRoute?:boolean) {
  if(!userId || !medals?.length)return
  // The regular account may only display EXPLORER from its current
  // in-memory selection. Preserve an earlier permanent sprint pin.
  const pin=sessionRoute ? 'route' : readPref(userId,'medal')
  if(sessionRoute===false && pin==='route')return
  return medals.find(a=>a.earned && a.id===pin)
}

export function Crest({award}:{award?:Award}) {
  const Icon=award ? symbols.get(award.id) ?? Star : Medal
  return <span aria-hidden="true" className="st-crest" data-gold={award?.earned || undefined}>
    <Icon size={22} strokeWidth={2.2}/>
  </span>
}
