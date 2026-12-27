import type {PairAssets} from '../motion/studio/athleteSource'
import {useId, useMemo, useRef, type CSSProperties, type KeyboardEvent} from 'react'
import {Flag} from 'lucide-react'
import {duelComparison,trainingTime} from '../../lib/raceTimeDisplay'
import type {ReplayStart} from '../motion/replayClock'
import type {replayComparison} from '../motion/replayComparison'
import ReplayRunner, { GhostIceFilter } from '../motion/ReplayRunner'
import {type Look} from '../motion/settings'
import './pairLane.css'

type Pair=NonNullable<ReturnType<typeof replayComparison>>
type Props={
  model:ReplayStart
  ready:number
  expanded:boolean
  outfit:Look|undefined
  rivalLook?:Look
  externalGhost?:boolean
  distance:number
  goTo:(m:number)=>void
  jumpToTime:(ms:number)=>void
  mode:'ghost'|'duel'
  training?:boolean
  pair:Pair
  frame:ReturnType<Pair['at']>
  elapsed:number
  ownMs:number
  rivalMs:number
}

// Keep the readout and the pre-finish comparison at the same precision.
export const laneMetres=(m:number)=>m.toFixed(1)
// Native ranges snap to tenths. Keep the final step selectable until the
// recorded arrival, even when the displayed metres would round up early.
export function lanePosition(m:number,distance:number,arrived:boolean){
  const reading=laneMetres(m)
  const short=!arrived&&reading===laneMetres(distance)
  const label=short?'<'+distance+' m':reading.replace('.',',')+' m'
  return {label,spoken:short?'unter '+distance+' m':label,
    value:arrived?distance:Math.min(m,distance-.1)}
}
const number=(n:number)=>n.toFixed(1).replace('.',',')
function placement(position:number,expanded:boolean){
  // Translate the lane anchor after zooming about it. Reversing the
  // order would visually move a runner even at the same distance.
  return {transform:'translateX('+100*position+'%)'+(expanded?' scale(var(--pair-zoom))':'')}
}
function Athlete({assets,model,ready,expanded,outfit,distance,m,position}:Pick<Props,'model'|'ready'|'expanded'|'distance'>&{outfit:Look,assets:PairAssets,m:number,position:number}){
  const canvas=useRef<HTMLCanvasElement>(null)
  return <div className="st-pacer" aria-hidden style={placement(position,expanded)}>
    <ReplayRunner compact={!expanded} pair={assets} model={model} canvas={canvas} look={outfit} ready={ready} m={m} distance={distance}/>
  </div>
}

// Never infer a competitor's appearance from the viewer's body or palette.
// A private trace shows only a position marker.
export function replayRival(mode:Props['mode'],outfit:Look|undefined,shared?:Look,externalGhost=false){
  return mode==='ghost'&&!externalGhost?outfit:shared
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

export default function PairLane({model,ready,expanded,outfit,rivalLook:shared,externalGhost,distance,goTo,jumpToTime,mode,pair,frame,elapsed,ownMs,rivalMs,training}:Props){
  const assets=useMemo<PairAssets>(()=>new Map(),[pair,expanded])
  const rivalLook=replayRival(mode,outfit,shared,externalGhost)
  const iceId=useId()
  const ice=mode==='ghost'&&!externalGhost&&!!rivalLook
  const positions=view(distance,pair,frame)
  // Keep the silhouettes apart through a pass. Ease into a wider
  // vertical separation as the gap closes and before the finish camera
  // locks. Never offset equal distances horizontally, even for a tie.
  const space=expanded&&frame.finishRemainingM===null?Math.min(1,Math.abs(positions.own-positions.rival)*1.55,
    Math.max(0,distance-Math.max(frame.ownM,frame.rivalM))/8):0
  const zoom=1+.17*space*space*(3-2*space)
  const finishX=pair.winner==='rival'?positions.rival:positions.own
  const times=mode==='ghost' && training
    ? {mine:trainingTime(ownMs),rival:trainingTime(rivalMs)}
    : duelComparison(ownMs,rivalMs)
  const own=lanePosition(frame.ownM,distance,elapsed>=ownMs)
  const rival=lanePosition(frame.rivalM,distance,elapsed>=rivalMs)
  // A finished lane stays at max while the other runner is still moving.
  // Native End emits no input at max. Both views must seek the exact time.
  function endpoint(event:KeyboardEvent<HTMLInputElement>,finish:number){
    if(event.key!=='Home'&&event.key!=='End')return
    event.preventDefault()
    jumpToTime(event.key==='Home'?0:finish)
  }
  const lanes=[
    {side:'rival',label:mode==='ghost'?'Ghost':'Rivale',m:frame.rivalM,speed:frame.rivalSpeedMps,position:positions.rival,finish:rivalMs,time:times.rival},
    {side:'own',label:'Du',m:frame.ownM,speed:frame.ownSpeedMps,position:positions.own,finish:ownMs,time:times.mine}
  ] as const
  return <div className="st-lane" data-pair={mode} data-ice={ice||undefined} style={{
    '--pair-zoom':expanded?zoom.toFixed(3):undefined,
    '--ghost-ice':ice?'url("#'+iceId+'")':undefined,
  } as CSSProperties}>
    <div className="st-stadium" style={{transform:'translateX('+(-positions.middle/distance*18)+'%)'}}/>
    {ice&&<GhostIceFilter id={iceId}/>}
    {lanes.map(lane=>{
      const arrived=elapsed>=lane.finish
      const poseM=!arrived&&frame.finishRemainingM!==null?distance-frame.finishRemainingM:lane.m
      const chase=frame.closing===lane.side
      const trend=frame.gaining===lane.side
      const mine=lane.side==='own'
      const progress=mine?own:rival
      const look=mine?outfit:rivalLook
      const hint=chase?(mine?'Holst auf':'Holt auf'):trend?(mine?'Legst zu':'Legt zu'):''
      const extra=trend&&chase?(mine?' und legst zu':' und legt zu'):''
      const pace=lane.speed!==null?'Ø '+number(lane.speed)+' m/s':''
      const readout=<>
        <strong>{lane.label}<Flag size={13} fill="currentColor" aria-hidden/></strong>
        <b>{arrived?lane.time:progress.label}</b>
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
      return <div key={lane.side} data-side={lane.side} data-private={!mine&&!rivalLook||undefined} data-m={lane.m} className="st-pair-row">
        <button type="button" className="st-pair-label"
          aria-label={lane.label+' – zum Zieleinlauf springen'}
          aria-description={'Pausiert bei '+lane.time+'. '+(arrived?'Im Ziel':progress.spoken+' '+pace+' '+hint+extra)}
          aria-current={elapsed===lane.finish?'time':undefined}
          title={lane.label+' · Zieleinlauf bei '+lane.time}
          onClick={()=>jumpToTime(lane.finish)}>{readout}</button>
        <div className="st-pair-track">
          {frame.finishRemainingM!==null&&<i className="st-pair-line" aria-hidden
            style={{transform:'translateX('+100*finishX+'%)'}}/>}
          {!look?<div className="st-pacer" aria-hidden style={placement(lane.position,expanded)}>
            <span className="st-profile-marker"/>
          </div>:<Athlete assets={assets} model={model} {...{ready,expanded,distance}} outfit={look} m={poseM} position={lane.position}/>}
          <i className="st-pair-bar"><i style={{width:100*lane.m/distance+'%'}}/></i>
        </div>
      </div>
    })}
    {expanded ? lanes.map(lane=>{
      const mine=lane.side==='own'
      const progress=mine?own:rival
      return <input key={lane.side} data-seek={lane.side} type="range" min={0} max={distance} step={.1}
        value={progress.value}
        aria-label={mine?'Streckenposition im Replay':'Streckenposition '+lane.label}
        aria-valuetext={lane.label+' '+progress.spoken}
        aria-description="Zum ersten Erreichen der Distanz springen. Pausiert beide Bahnen."
        title={lane.label+' · Distanz wählen'}
        onKeyDown={event=>endpoint(event,lane.finish)}
        onChange={event=>{
          const time=pair.timeAt(lane.side,Number(event.target.value))
          if(time!==null)jumpToTime(time)
        }}/>
    }) : <input type="range" min={0} max={distance} step={.1} value={own.value} aria-label="Streckenposition im Replay"
      aria-valuetext={'Du '+own.spoken+', '+lanes[0].label+' '+rival.spoken}
      onKeyDown={event=>endpoint(event,ownMs)}
      title="Zur eigenen ersten Überquerung springen" onChange={e=>goTo(Number(e.target.value))}/>}
  </div>
}
