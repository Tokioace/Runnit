import type {PairAssets} from '../motion/studio/athleteSource'
import {memo, useCallback, useLayoutEffect, useMemo, useRef} from 'react'
import {Flag} from 'lucide-react'
import {duelComparison} from '../../lib/raceTimeDisplay'
import type {ReplayStart} from '../motion/replayClock'
import type {replayComparison} from '../motion/replayComparison'
import ReplayRunner, {CompactRunner} from '../motion/ReplayRunner'
import Sprinter, {animateSprinter} from '../motion/Sprinter'
import {teamLook, teamModel, type Look} from '../motion/settings'
import './pairLane.css'

type Pair=NonNullable<ReturnType<typeof replayComparison>>
type Props={
  model:ReplayStart
  ready:number
  expanded:boolean
  outfit:Look
  distance:number
  goTo:(m:number)=>void
  jumpToTime:(ms:number)=>void
  mode:'ghost'|'duel'
  pair:Pair
  frame:ReturnType<Pair['at']>
  elapsed:number
  ownMs:number
  rivalMs:number
}

const number=(n:number)=>n.toFixed(1).replace('.',',')
const Vector=memo(Sprinter)
function Athlete({assets,model,ready,expanded,outfit,distance,m,position}:Pick<Props,'model'|'ready'|'expanded'|'outfit'|'distance'>&{assets:PairAssets,m:number,position:number}){
  const rig=useRef<HTMLDivElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const poseVector=useCallback((meters:number)=>{
    const svg=rig.current?.querySelector<SVGSVGElement>('svg.stride')
    if(svg)animateSprinter(svg,.08+meters/3.8,Math.max(0,1-meters/2)**2,Math.max(0,1-meters/16))
  },[])
  useLayoutEffect(()=>{
    if(!canvas.current?.dataset.live)poseVector(m)
  },[m,outfit,distance,expanded,poseVector])
  return <div className="st-pacer" ref={rig} aria-hidden style={{transform:'translateX('+100*position+'%)'}}>
    {expanded?<ReplayRunner pair={assets} model={model} canvas={canvas} poseVector={poseVector} look={outfit} ready={ready} m={m} distance={distance}/>:<CompactRunner look={outfit} m={m}/>}
    <Vector athlete={outfit} replay/>
  </div>
}

// A shared trace carries no outfit. Use a local stand-in with a distinct
// silhouette and contrasting shirt. A Ghost keeps the owner's exact kit.
export function replayRival(mode:Props['mode'],outfit:Look):Look{
  if(mode==='ghost')return outfit
  const team=teamModel(outfit)
  if(team===undefined)return {...outfit,accent:outfit.accent===1?3:1,fabric:outfit.fabric===0?3:0}
  const rival=teamLook(team===0?1:0,false)
  if(rival.accent===outfit.accent)rival.accent=outfit.accent===1?3:1
  rival.fabric=outfit.fabric===1?0:1
  return rival
}

// Magnify close passes until the first crossing. Then lock the stadium
// and the winner in that exact frame, with a fixed scale to the line.
function view(distance:number,pair:Pair,frame:Props['frame']){
  const remaining=frame.finishRemainingM
  const middle=remaining===null?(frame.ownM+frame.rivalM)/2:distance-pair.finishGapM/2
  const camera=.35+.30*middle/distance
  const gap=remaining===null?frame.ownM-frame.rivalM:pair.finishGapM
  const offset=.335*Math.tanh(gap/7)
  if(remaining===null)return {middle,own:camera+offset,rival:camera-offset}
  const line=camera+offset
  const behind=gap>0?line-2*offset*(remaining/gap):line
  return {middle,own:pair.winner==='own'?line:behind,rival:pair.winner==='rival'?line:behind}
}

export default function PairLane({model,ready,expanded,outfit,distance,goTo,jumpToTime,mode,pair,frame,elapsed,ownMs,rivalMs}:Props){
  const assets=useMemo<PairAssets>(()=>new Map(),[pair,expanded])
  const rivalLook=useMemo(()=>replayRival(mode,outfit),[mode,outfit])
  const positions=view(distance,pair,frame)
  const finishX=pair.winner==='rival'?positions.rival:positions.own
  const times=duelComparison(ownMs,rivalMs)
  // Tenths of a metre can round up to the line before the recorded finish.
  function progress(m:number,finish:number,spoken=false){
    if(elapsed<finish&&number(m)===number(distance))return (spoken?'unter ':'<')+distance+' m'
    return number(m)+' m'
  }
  const lanes=[
    {side:'rival',label:mode==='ghost'?'Ghost':'Rivale',m:frame.rivalM,speed:frame.rivalSpeedMps,position:positions.rival,finish:rivalMs,time:times.rival},
    {side:'own',label:'Du',m:frame.ownM,speed:frame.ownSpeedMps,position:positions.own,finish:ownMs,time:times.mine}
  ] as const
  return <div className="st-lane" data-pair={mode}>
    <div className="st-stadium" style={{transform:'translateX('+(-positions.middle/distance*18)+'%)'}}/>
    {lanes.map(lane=>{
      const arrived=elapsed>=lane.finish
      const poseM=!arrived&&frame.finishRemainingM!==null?distance-frame.finishRemainingM:lane.m
      const chase=frame.closing===lane.side
      const trend=frame.gaining===lane.side
      const mine=lane.side==='own'
      const hint=chase?(mine?'Holst auf':'Holt auf'):trend?(mine?'Legst zu':'Legt zu'):''
      const extra=trend&&chase?(mine?' und legst zu':' und legt zu'):''
      const pace=lane.speed!==null?'Ø '+number(lane.speed)+' m/s':''
      const readout=<>
        <strong>{lane.label}{expanded&&<Flag size={13} fill="currentColor" aria-hidden/>}</strong>
        <b>{arrived?lane.time:progress(lane.m,lane.finish)}</b>
        <span className="st-pair-pace">
          <small title={pace?'Durchschnitt der letzten Sekunde':undefined}>{arrived?'Im Ziel':pace}</small>
          {hint&&<span className="st-pair-cue">
            {trend&&<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <path d="M1 13 6 8 9 10 15 3M8 3H15V10" fill="none" stroke="currentColor" strokeWidth="2"/>
            </svg>}
            {hint}{extra&&<span className="sr-only">{extra}</span>}
          </span>}
        </span>
      </>
      return <div key={lane.side} data-side={lane.side} data-m={lane.m} className="st-pair-row">
        {expanded?<button type="button" className="st-pair-label"
          aria-label={lane.label+' – zum Zieleinlauf springen'}
          aria-description={'Pausiert bei '+lane.time+'. '+(arrived?'Im Ziel':progress(lane.m,lane.finish,true)+' '+pace+' '+hint+extra)}
          aria-current={elapsed===lane.finish?'time':undefined}
          title={lane.label+' · Zieleinlauf bei '+lane.time}
          onClick={()=>jumpToTime(lane.finish)}>{readout}</button>:
          <div className="st-pair-label">{readout}</div>}
        <div className="st-pair-track">
          {frame.finishRemainingM!==null&&<i className="st-pair-line" aria-hidden
            style={{transform:'translateX('+100*finishX+'%)'}}/>}
          <Athlete assets={assets} model={model} {...{ready,expanded,distance}} outfit={lane.side==='own'?outfit:rivalLook} m={poseM} position={lane.position}/>
          <i className="st-pair-bar"><i style={{width:100*lane.m/distance+'%'}}/></i>
        </div>
      </div>
    })}
    {expanded ? lanes.map(lane=>{
      const mine=lane.side==='own'
      return <input key={lane.side} data-seek={lane.side} type="range" min={0} max={distance} step={.1}
        value={lane.m}
        aria-label={mine?'Streckenposition im Replay':'Streckenposition '+lane.label}
        aria-valuetext={lane.label+' '+progress(lane.m,lane.finish,true)}
        aria-description="Zum ersten Erreichen der Distanz springen. Pausiert beide Bahnen."
        title={lane.label+' · Distanz wählen'}
        onKeyDown={event=>{
          // A finished lane stays at max until the other runner finishes.
          // Native End would then emit no input event. Home also owns GO.
          if(event.key!=='Home' && event.key!=='End')return
          event.preventDefault()
          jumpToTime(event.key==='Home'?0:lane.finish)
        }}
        onChange={event=>{
          const time=pair.timeAt(lane.side,Number(event.target.value))
          if(time!==null)jumpToTime(time)
        }}/>
    }) : <input type="range" min={0} max={distance} step={.1} value={frame.ownM} aria-label="Streckenposition im Replay"
      aria-valuetext={'Du '+progress(frame.ownM,ownMs,true)+', '+lanes[0].label+' '+progress(frame.rivalM,rivalMs,true)}
      title="Zur eigenen ersten Überquerung springen" onChange={e=>goTo(Number(e.target.value))}/>}
  </div>
}
