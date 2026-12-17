import type {PairAssets} from '../motion/studio/athleteSource'
import {memo, useCallback, useLayoutEffect, useMemo, useRef} from 'react'
import {duelComparison} from '../../lib/raceTimeDisplay'
import {ReplayStart} from '../motion/replayClock'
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
    <Vector athlete={outfit}/>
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

// One elapsed timestamp feeds both independent poses. A shared tracking
// camera keeps small overtakes visible. The two rails retain the full scale.
export default function PairLane({model,ready,expanded,outfit,distance,goTo,mode,pair,frame,elapsed,ownMs,rivalMs}:Props){
  const assets=useMemo<PairAssets>(()=>new Map(),[pair,expanded])
  const second=useMemo(()=>new ReplayStart(),[pair])
  const rivalLook=useMemo(()=>replayRival(mode,outfit),[mode,outfit])
  const middle=(frame.ownM+frame.rivalM)/2
  const camera=.35+.30*middle/distance
  const offset=.335*Math.tanh((frame.ownM-frame.rivalM)/7)
  const times=duelComparison(ownMs,rivalMs)
  // Tenths of a metre can round up to the line before the recorded finish.
  function progress(m:number,finish:number,spoken=false){
    if(elapsed<finish&&number(m)===number(distance))return (spoken?'unter ':'<')+distance+' m'
    return number(m)+' m'
  }
  const lanes=[
    {side:'rival',label:mode==='ghost'?'Ghost':'Rivale',m:frame.rivalM,speed:frame.rivalSpeedMps,position:camera-offset,clock:second,finish:rivalMs,time:times.rival},
    {side:'own',label:'Du',m:frame.ownM,speed:frame.ownSpeedMps,position:camera+offset,clock:model,finish:ownMs,time:times.mine}
  ]
  return <div className="st-lane" data-pair={mode}>
    <div className="st-stadium" style={{transform:'translateX('+(-middle/distance*18)+'%)'}}/>
    {lanes.map(lane=>{
      const arrived=elapsed>=lane.finish
      const chase=frame.closing===lane.side
      const trend=frame.gaining===lane.side
      const mine=lane.side==='own'
      const hint=chase?(mine?'Holst auf':'Holt auf'):trend?(mine?'Legst zu':'Legt zu'):''
      const pace=lane.speed!==null?'Ø '+number(lane.speed)+' m/s':''
      return <div key={lane.side} data-side={lane.side} data-m={lane.m} className="st-pair-row">
        <div className="st-pair-label">
          <strong>{lane.label}</strong>
          <b>{arrived?lane.time:progress(lane.m,lane.finish)}</b>
          <div className="st-pair-pace">
            <small title={pace?'Durchschnitt der letzten Sekunde':undefined}>{arrived?'Im Ziel':pace}</small>
            {hint&&<span className="st-pair-cue">
              {trend&&<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                <path d="M1 13 6 8 9 10 15 3M8 3H15V10" fill="none" stroke="currentColor" strokeWidth="2"/>
              </svg>}
              {hint}{trend&&chase&&<span className="sr-only">{mine?' und legst zu':' und legt zu'}</span>}
            </span>}
          </div>
        </div>
        <div className="st-pair-track">
          <Athlete assets={assets} model={lane.clock} {...{ready,expanded,distance}} outfit={lane.side==='own'?outfit:rivalLook} m={lane.m} position={lane.position}/>
          <i className="st-pair-bar"><i style={{width:100*lane.m/distance+'%'}}/></i>
        </div>
      </div>
    })}
    <input type="range" min={0} max={distance} step={.1} value={frame.ownM} aria-label="Streckenposition im Replay"
      aria-valuetext={'Du '+progress(frame.ownM,ownMs,true)+', '+lanes[0].label+' '+progress(frame.rivalM,rivalMs,true)}
      title="Zur eigenen ersten Überquerung springen" onChange={e=>goTo(Number(e.target.value))}/>
  </div>
}
