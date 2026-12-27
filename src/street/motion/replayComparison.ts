import { crossing } from './replaySections.ts'
import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost.ts'
import { atTime } from '../geometry.ts'
import { replayLaunch } from './replayLaunch.ts'

type Side='own'|'rival'
const windowMs=1000
// Allow up to 100 ms of jitter on half-second observations.
const maxGapMs=600
const levelM=.1
const epsilonM=1e-9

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
      if(dt>maxGapMs||dm<=0||dm>12*dt/1000+epsilonM)return null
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
    return {index,m:meters(t),interpolated:points[index].ms!==t,
      sparse:points[i].ms-points[i-1].ms>maxGapMs,speed:current,
      change:current===null||previous===null?null:current-previous}
  }
  // Invert the same launch used for the rendered positions, then seek
  // the first observed crossing. No second clock and no time rescaling.
  const timeAt=(m:number)=>Number.isFinite(m)
    ? launch?.timeAt(m) ?? crossing(points,distance,timeMs,m) : null
  return {timeMs,sample,meters,points,nextPoint,timeAt,launchEndMs:launch?.endMs??0}
}

type Lane=NonNullable<ReturnType<typeof lane>>

// Raw progress is linear between consecutive fixes. Check every change
// of slope on either lane, including unsynchronised observations. A pass
// and a pass back can otherwise look like one uninterrupted chase.
function closingGap(ahead:Lane,behind:Lane,t:number,visibleGap:number){
  const gap=(ms:number)=>atTime(ahead.points,ms)-atTime(behind.points,ms)
  const start=t-windowMs,first=gap(start),last=gap(t)
  if(last<levelM-epsilonM||first-last<1-epsilonM)return false
  let i=ahead.nextPoint(start),j=behind.nextPoint(start),previous=first
  while(ahead.points[i].ms<t||behind.points[j].ms<t){
    const a=ahead.points[i].ms,b=behind.points[j].ms
    const ms=Math.min(a,b)
    const current=gap(ms)
    if(current<levelM-epsilonM||current>previous+epsilonM)return false
    if(ms===a)i++
    if(ms===b)j++
    previous=current
  }
  if(last>previous+epsilonM)return false
  // Easing can briefly pull the two runners apart during launch.
  // Never infer a chase from the drawing, only veto a contradictory cue.
  return visibleGap<=ahead.meters(t-100)-behind.meters(t-100)+epsilonM
}

// A replay bookmark, not a measured split. Walk both piecewise-linear
// traces once, excluding the synthetic start/finish anchors. Check every
// knot so a brief pass back cannot disappear between two display frames.
function firstPass(a:Lane,b:Lane){
  const valid=(points:SprintGhost['points'],i:number)=>{
    const dt=points[i].ms-points[i-1].ms,dm=points[i].m-points[i-1].m
    return dt<=maxGapMs&&dm>0&&dm<=12*dt/1000+epsilonM
  }
  // A stationary hold can delay either eased launch past 2.5 s from GO.
  // Only use raw crossings once both displayed lanes follow the fixes.
  let t=Math.ceil(Math.max(2500,a.points[1].ms,b.points[1].ms,a.launchEndMs,b.launchEndMs))
  const end=Math.min(a.points[a.points.length-2].ms,b.points[b.points.length-2].ms)
  if(end<=t)return null
  let i=a.nextPoint(t+1),j=b.nextPoint(t+1)
  let gap=atTime(a.points,t)-atTime(b.points,t)
  const strong=(value:number)=>Math.abs(value)>=1-epsilonM?Math.sign(value):0
  let side=strong(gap),since=t
  let prior=0,lastLead=t,pass:number|null=null
  while(t<end){
    const u=Math.min(a.points[i].ms,b.points[j].ms)
    const next=atTime(a.points,u)-atTime(b.points,u)
    const nextSide=strong(next)
    if(!valid(a.points,i)||!valid(b.points,j)){
      prior=0
      pass=null
      since=u
    }else{
      if(nextSide!==side)since=u
      if(prior){
        // A second reversal, long dead heat or prolonged uncertainty
        // invalidates this candidate. Require a new sustained lead.
        if((!nextSide&&u-lastLead>2000)||(gap===0&&next===0)||
           (pass!==null&&next*prior>=0)){
          prior=0
          pass=null
        }else if(gap*prior>0&&next*prior<=0){
          pass=Math.round(t+(u-t)*gap/(gap-next))
        }
      }
      if(nextSide&&u-since>=500){
        if(prior===-nextSide&&pass!==null&&since-lastLead<=2000)return pass
        prior=nextSide
        lastLead=u
        pass=null
      }
    }
    t=u
    gap=next
    side=nextSide
    if(a.points[i].ms===t)i++
    if(b.points[j].ms===t)j++
  }
  return null
}

// For illustration only. The server result remains authoritative in a duel.
// Build once per pair and account lifetime, not on every animation frame.
export function replayComparison(distance:number,own:SprintGhost,rival:SprintGhost){
  const a=lane(distance,own),b=lane(distance,rival)
  if(!a||!b)return null
  const firstFinishMs=Math.min(a.timeMs,b.timeMs)
  const durationMs=Math.max(a.timeMs,b.timeMs)
  const winner:Side|null=a.timeMs===b.timeMs?null:a.timeMs<b.timeMs?'own':'rival'
  // Only the illustration holds its ground through a GPS reversal after
  // the first finish. Index the closest approach before each fix so a
  // seek gives the same pose as continuous playback, even mid-segment.
  const trailer=winner==='own'?b:a
  const closestBefore:number[]=[]
  let remaining=distance-trailer.meters(firstFinishMs)
  for(let i=trailer.nextPoint(firstFinishMs);i<trailer.points.length;i++){
    closestBefore[i]=remaining
    remaining=Math.min(remaining,distance-trailer.points[i].m)
  }
  const at=(ms:number)=>{
    const t=Number.isFinite(ms)?Math.min(durationMs,Math.max(0,ms)):0
    const x=a.sample(t),y=b.sample(t)
    const gapM=Math.abs(x.m-y.m)
    const finishRemainingM=t<firstFinishMs?null:Math.min(gapM,closestBefore[winner==='own'?y.index:x.index])
    const leader:Side|null=gapM<levelM-epsilonM?null:x.m>y.m?'own':'rival'
    // Show a chase only with two supported windows, a continuing lead,
    // and at least one metre recovered. Stop when either athlete finishes.
    let closing:Side|null=null
    if(leader&&t<firstFinishMs&&x.speed!==null&&y.speed!==null){
      if(leader==='own'?closingGap(a,b,t,gapM):closingGap(b,a,t,gapM))
        closing=leader==='own'?'rival':'own'
    }
    // A relative trend in two adjacent one-second averages. Compare
    // changes only if all four windows have usable observations.
    let gaining:Side|null=null
    if(t<firstFinishMs&&x.change!==null&&y.change!==null){
      if(x.change>=1&&x.change-y.change>=1)gaining='own'
      if(y.change>=1&&y.change-x.change>=1)gaining='rival'
    }
    return {ownM:x.m,rivalM:y.m,gapM,finishRemainingM,leader,closing,gaining,
      ownSpeedMps:x.speed,rivalSpeedMps:y.speed,
      sparse:x.sparse||y.sparse,interpolated:x.interpolated||y.interpolated}
  }
  const finish=at(firstFinishMs)
  const timeAt=(side:Side,m:number)=>(side==='own'?a:b).timeAt(m)
  return {durationMs,firstFinishMs,winner,timeAt,passMs:firstPass(a,b),finishGapM:finish.gapM,
    finishInterpolated:finish.interpolated,finishSparse:finish.sparse,at}
}
