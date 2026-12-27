import {atTime,type Progress} from '../geometry.ts'
import {raceCentiseconds} from '../../lib/raceTimeDisplay.ts'

// Sprint traces can pause or move backwards. A distance jump seeks its
// first crossing, while time scrubbing preserves every reversal and hold.
export function crossing(points:Progress[],distance:number,ms:number,m:number){
  if(m<=0)return 0
  if(m>=distance)return ms
  const i=points.findIndex(p=>p.m>=m)
  if(i<=0)return null
  const a=points[i-1],b=points[i]
  return Math.round(a.ms+(m-a.m)/(b.m-a.m)*(b.ms-a.ms))
}

export function replaySplits(points:Progress[],distance:number,ms:number){
  return [0,1,2,3,4].flatMap(index=>{
    const m=distance*index/4
    const time=crossing(points,distance,ms,m)
    return time===null?[]:[{m,time}]
  })
}

// GPS training records progress on the planned path, including any return
// leg. Only offer shortcuts when the trace itself contains both endpoints.
// In particular, crossing() alone would always supply a finish.
export function courseStops(points:Progress[],distance:number,ms:number){
  const end=points[points.length-1]
  if(points.length<2||!Number.isFinite(distance)||distance<=0||!Number.isSafeInteger(ms)||ms<=0||
    points[0].ms!==0||points[0].m!==0||end.ms!==ms||end.m!==distance||
    points.some((p,i)=>!Number.isSafeInteger(p.ms)||!Number.isFinite(p.m)||
      (i>0&&(p.ms<=points[i-1].ms||p.m<points[i-1].m))))return []
  const stops=replaySplits(points,distance,ms)
  return stops.length===5&&stops.every((stop,i)=>!i||stop.time>stops[i-1].time)?stops:[]
}

export const replayDistance=(m:number)=>m.toFixed(1).replace('.',',')+' m'

// Crossing times use whole milliseconds. Inverting the rounded time can
// put a quarter just across the display's 0.1 m rounding boundary. Use the
// selected mark for that tick only, without modifying the recorded trace.
export function courseReplayFrame(points:Progress[],stops:ReturnType<typeof courseStops>,elapsed:number){
  const stop=stops.find(s=>s.time===elapsed)
  const m=stop?.m??atTime(points,elapsed)
  const finish=stops[stops.length-1]
  const label=replayDistance(m)
  // Both the clock and the distance can round to the finish before the
  // final fix. Keep that state distinct for the screen and VoiceOver.
  return {m,label:finish&&elapsed<finish.time&&label===replayDistance(finish.m)?'vor dem Ziel':label}
}

// At least one observation in each interval. Do not rank two sections
// whose interpolated times tie at the precision shown in the player.
export function sectionTimes(splits:ReturnType<typeof replaySplits>,points:Progress[]){
  if(splits.length!==5)return []
  return splits.slice(1).map(({m,time},i)=>{
    const from=splits[i].time
    // GO and the exact finish are synthesized by recordedSprint. A real
    // fix at 3/4 distance can support the last leg, the goal anchor cannot.
    const observed=time>from&&points.some((p,index)=>index>0&&index<points.length-1&&
      (p.ms>from||i===3&&p.ms===from)&&p.ms<=time)
    return {label:[splits[i].m,m].map(x=>String(x).replace('.',',')).join('–'),
      from,to:time,duration:observed?time-from:null}
  })
}

export function pairedSections(own:ReturnType<typeof sectionTimes>,other:ReturnType<typeof sectionTimes>){
  if(own.length!==4||other.length!==4)return []
  return own.map((row,i)=>{
    const a=row.duration,b=other[i].duration
    // Compare the visible clocks. A missing split is distinct from a displayed tie.
    const delta=a===null||b===null?null:raceCentiseconds(a)-raceCentiseconds(b)
    return {...row,other:b,gapCs:delta===null?null:Math.abs(delta),faster:!delta?null:delta<0?'own':'other'}
  })
}

// Use the table's rounded comparisons. Even when highlighting the other
// runner's gain, the shortcut seeks the start on the viewer's own clock.
export function strongestGain(rows:ReturnType<typeof pairedSections>,side:'own'|'other'='own'){
  if(rows.length!==4)return null
  let best:{from:number,label:string,gainCs:number}|null=null
  let tied=false
  for(const row of rows){
    if(!row)return null
    const {duration,other,from,label,faster,gapCs:gainCs}=row
    if(duration===null||other===null||duration<=0||other<=0||
      !Number.isSafeInteger(duration)||!Number.isSafeInteger(other))return null
    if(faster!==side||gainCs===null||gainCs<=0)continue
    if(!best||gainCs>best.gainCs){
      best={from,label,gainCs}
      tied=false
    }else if(gainCs===best.gainCs)tied=true
  }
  return tied?null:best
}
