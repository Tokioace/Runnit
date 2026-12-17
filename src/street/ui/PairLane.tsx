import type {PairAssets} from '../motion/studio/athleteSource'
import {memo, useCallback, useLayoutEffect, useMemo, useRef} from 'react'
import {duelComparison} from '../../lib/raceTimeDisplay'
import {ReplayStart} from '../motion/replayClock'
import type {replayComparison} from '../motion/replayComparison'
import ReplayRunner from '../motion/ReplayRunner'
import Sprinter, {animateSprinter} from '../motion/Sprinter'
import type {Look} from '../motion/settings'
import './pairLane.css'

type Props={
  model:ReplayStart
  ready:number
  expanded:boolean
  outfit:Look
  distance:number
  goTo:(m:number)=>void
  mode:'ghost'|'duel'
  pair:NonNullable<ReturnType<typeof replayComparison>>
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
    {expanded&&<ReplayRunner pair={assets} model={model} canvas={canvas} poseVector={poseVector} look={outfit} ready={ready} m={m} distance={distance}/>}
    <Vector athlete={outfit}/>
  </div>
}

// One elapsed timestamp feeds both independent poses. A shared tracking
// camera keeps small overtakes visible. The two rails retain the full scale.
export default function PairLane({model,ready,expanded,outfit,distance,goTo,mode,pair,elapsed,ownMs,rivalMs}:Props){
  const assets=useMemo<PairAssets>(()=>new Map(),[pair,expanded])
  const second=useMemo(()=>new ReplayStart(),[pair])
  const rivalLook=useMemo(()=>mode==='ghost'?outfit:
    {...outfit,accent:outfit.accent===1?3:1,fabric:outfit.fabric===0?3:0},[mode,outfit])
  const frame=pair.at(elapsed)
  const middle=(frame.ownM+frame.rivalM)/2
  const camera=.35+.30*middle/distance
  const offset=.335*Math.tanh((frame.ownM-frame.rivalM)/7)
  const times=duelComparison(ownMs,rivalMs)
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
      const hint=chase?'Holt auf':trend?'Legt zu':lane.speed!==null?'Ø '+number(lane.speed)+' m/s':''
      return <div key={lane.side} data-side={lane.side} data-m={lane.m} className="st-pair-row">
        <div className="st-pair-label">
          <strong>{lane.label}</strong>
          <b>{arrived?lane.time:number(lane.m)+' m'}</b>
          <small>{arrived?'Im Ziel':hint}</small>
        </div>
        <div className="st-pair-track">
          <Athlete assets={assets} model={lane.clock} {...{ready,expanded,distance}} outfit={lane.side==='own'?outfit:rivalLook} m={lane.m} position={lane.position}/>
          <i className="st-pair-bar"><i style={{width:100*lane.m/distance+'%'}}/></i>
        </div>
      </div>
    })}
    <input type="range" min={0} max={distance} step={.1} value={frame.ownM} aria-label="Streckenposition im Replay"
      aria-valuetext={'Du '+number(frame.ownM)+' m, '+lanes[0].label+' '+number(frame.rivalM)+' m'}
      title="Zur eigenen ersten Überquerung springen" onChange={e=>goTo(Number(e.target.value))}/>
  </div>
}
