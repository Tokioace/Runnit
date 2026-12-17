import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost.ts'
import { atTime } from '../geometry.ts'
import { replayLaunch } from './replayLaunch.ts'

type Side='own'|'rival'
const windowMs=1000
// Allow up to 100 ms of jitter on half-second observations.
const maxGapMs=600

// Equal GO origin, independent finish times. Only use the two traces
// selected for this run. A result time alone cannot supply a missing lane.
function lane(distance:number,run:SprintGhost){
  const clean=decodeGhost(distance,run)
  if(!clean||clean.points.some(p=>p.m===distance&&p.ms!==clean.timeMs))return null
  const {points,timeMs}=clean
  const launch=replayLaunch(points)
  const meters=(ms:number)=>ms>=timeMs?distance:launch?.metersAt(ms)??atTime(points,ms)

  // Estimate forward progress over the preceding second. Use the raw
  // trace, never the eased start or synthetic GO and finish anchors.
  // Displacement lacks the accuracy and path metadata needed to infer
  // athlete acceleration or claim an instantaneous running speed.
  function speed(i:number,ms:number){
    if(i<1||i>=points.length-1||ms<points[1].ms+windowMs)return null
    const start=ms-windowMs
    for(let j=i;points[j].ms>start;j--){
      const dt=points[j].ms-points[j-1].ms
      const dm=points[j].m-points[j-1].m
      if(dt>maxGapMs||dm<=0||dm*1000>12*dt)return null
    }
    return (atTime(points,ms)-atTime(points,start))*1000/windowMs
  }

  function nextPoint(t:number){
    let lo=0,hi=points.length-1
    while(lo<hi){
      const mid=(lo+hi)>>>1
      if(points[mid].ms<t)lo=mid+1
      else hi=mid
    }
    return lo
  }

  function sample(ms:number){
    const t=Math.min(ms,timeMs)
    const index=nextPoint(t),i=Math.max(1,index)
    const current=speed(index,t)
    const previous=current===null?null:speed(nextPoint(t-windowMs),t-windowMs)
    return {m:meters(t),interpolated:points[index].ms!==t,
      sparse:points[i].ms-points[i-1].ms>maxGapMs,speed:current,
      change:current===null||previous===null?null:current-previous}
  }
  return {timeMs,sample,meters}
}

// For illustration only. The server result remains authoritative in a duel.
// Build once per pair and account lifetime, not on every animation frame.
export function replayComparison(distance:number,own:SprintGhost,rival:SprintGhost){
  const a=lane(distance,own),b=lane(distance,rival)
  if(!a||!b)return null
  const firstFinishMs=Math.min(a.timeMs,b.timeMs)
  const durationMs=Math.max(a.timeMs,b.timeMs)
  const winner:Side|null=a.timeMs===b.timeMs?null:a.timeMs<b.timeMs?'own':'rival'
  const at=(ms:number)=>{
    const t=Number.isFinite(ms)?Math.min(durationMs,Math.max(0,ms)):0
    const x=a.sample(t),y=b.sample(t)
    const gapM=Math.abs(x.m-y.m)
    const leader:Side|null=gapM<.1?null:x.m>y.m?'own':'rival'
    // Show a chase only with two supported windows, a continuing lead,
    // and at least one metre recovered. Stop when either athlete finishes.
    let closing:Side|null=null
    if(leader&&t<firstFinishMs&&x.speed!==null&&y.speed!==null){
      const direction=leader==='own'?1:-1
      const before=a.meters(t-windowMs)-b.meters(t-windowMs)
      if(direction*before-gapM>=1&&direction*(y.speed-x.speed)>0)
        closing=leader==='own'?'rival':'own'
    }
    // A relative trend in two adjacent one-second averages. Compare
    // changes only if all four windows have usable observations.
    let gaining:Side|null=null
    if(t<firstFinishMs&&x.change!==null&&y.change!==null){
      if(x.change>=1&&x.change-y.change>=1)gaining='own'
      if(y.change>=1&&y.change-x.change>=1)gaining='rival'
    }
    return {ownM:x.m,rivalM:y.m,gapM,leader,closing,gaining,
      ownSpeedMps:x.speed,rivalSpeedMps:y.speed,
      sparse:x.sparse||y.sparse,interpolated:x.interpolated||y.interpolated}
  }
  const finish=at(firstFinishMs)
  return {durationMs,firstFinishMs,winner,finishGapM:finish.gapM,
    finishInterpolated:finish.interpolated,finishSparse:finish.sparse,at}
}
