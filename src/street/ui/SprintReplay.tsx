import { useSyncExternalStore, useState, useRef, useMemo, useLayoutEffect } from 'react'
import { ChevronsRight, Flag, Maximize2, X, Pause, Play } from 'lucide-react'
import { ReplayStart, nextReplaySpeed, replaySpeed, watchReplay, type ReplayRate } from '../motion/replayClock'
import { replayLaunch } from '../motion/replayLaunch'
import { replayComparison } from '../motion/replayComparison'
import { courseReplayFrame, courseStops, crossing, replayDistance, replaySplits, sectionTimes, pairedSections, strongestGain } from '../motion/replaySections'
import PairLane, {laneMetres, lanePosition} from './PairLane.tsx'
import ReplayRunner from '../motion/ReplayRunner'
import RouteTrace from '../RouteTrace'
import { atTime, type Progress, type Point } from '../geometry'
import { formatRaceTime } from '../../lib/runnerHistory'
import { isSprintDistance } from '../../lib/sprintDistance'
import { comparisonClock, preciseDuelFinish, duelComparison, raceCentiseconds, formatRaceClock, trainingTime, preciseTrainingTime } from '../../lib/raceTimeDisplay'
import type { SprintGhost } from '../../lib/sprintGhost'
import { matchesArt, profileLook, type Look } from '../motion/settings'
import './timing.css'
import './finish.css'

// The parent owns evidence, eligibility and account lifetime. The replay
// receives only relative progress and, for routes, the planned course.
export type SprintReplayProps = {
  userId:string
  distance:number
  ms:number
  points?:Progress[]
  ghost?:SprintGhost
  rivalLook?:Look
  ownTime?:{current:number}
  preciseFinish?:boolean
  preciseTraining?:boolean
  externalGhost?:boolean
  path?:Point[]
  mode?:'solo'|'ghost'|'duel'|'route'
  label?:string
  onGhostClose?:()=>void
}

function SprintLane({outfit,m,distance,progress,goTo,expanded,follow,ready,model}:{model:ReplayStart,ready:number,follow:boolean,expanded:boolean,outfit:Look|undefined,m:number,distance:number,progress:ReturnType<typeof lanePosition>,goTo:(m:number)=>void}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const failed=useSyncExternalStore(model.listen,()=>model.unavailable,()=>false)
  // Horizontal position is trace data. The joint cycle is an illustration,
  // locked to displacement so a stationary sample holds the exact same pose.
  const fraction=Math.min(1,Math.max(0,m/distance))
  // A tracking shot in the result leaves the narrow space between the
  // two readouts clear for the head. Markers always use the full distance.
  const camera=follow?.45+fraction*.04:fraction
  const flag=follow?camera+Math.min(.5,(1-fraction)*distance/14):1
  return <div className="st-lane" data-photo={follow?distance-m<1:fraction>.9}>
    <div className="st-stadium" style={{transform:'translateX('+(-fraction*18)+'%)'}}/>
    <div className="st-hashmarks" style={{transform:'translateX('+(-m*31%88)+'px)'}}/>
    <div className="st-straight">
      {!expanded&&<div className="st-finish-post" style={{left:flag*100+'%'}}/>}
      <div className="st-gates">
        {[0,.25,.5,.75,1].map(gate=><i key={gate} data-cleared={m+.01>=distance*gate}/>)}
      </div>
      <div className="st-progress" style={{transform:'scaleX('+fraction+')'}}/>
      <div className="st-pacer" data-moving={m>0} style={{transform:'translateX('+camera*100+'%)'}}>
        {outfit?<ReplayRunner compact={!expanded} model={model} canvas={canvas} look={outfit} ready={ready} m={m} distance={distance}/>:<span className="st-profile-marker" aria-hidden/>}
      </div>
      {expanded&&<>
        <div className="st-cursor" aria-hidden style={{transform:'translateX('+fraction*100+'%)'}}/>
        <span className="st-trace-only" role="status">
          {!outfit||failed?<><b>Zeitspur</b>{outfit?'3D nicht verfügbar':'Look nicht verfügbar'}</>:null}
        </span>
      </>}
      <input type="range" min={0} max={distance} step={.1} value={progress.value}
        aria-label="Streckenposition im Replay" aria-valuetext={progress.spoken}
        title="Zur ersten Überquerung springen" onChange={e=>goTo(Number(e.target.value))}/>
    </div>
  </div>
}

const tempo=(value:number)=>String(value).replace('.',',')+'×'

type Pair=NonNullable<ReturnType<typeof replayComparison>>
export function comparisonLabel(pair:Pair,frame:ReturnType<Pair['at']>,elapsed:number,rival:string,training=false){
  // Keep the live gap in metres until both recorded finishes have passed.
  // Near the line a sub-decimetre gap must not turn a finish into a tie.
  if(elapsed>=pair.durationMs){
    if(!pair.winner)return 'Zeitgleich'
    const delta=pair.durationMs-pair.firstFinishMs
    const gap=training && delta>=1000?trainingTime(delta):duelComparison(pair.firstFinishMs,pair.durationMs).gap
    return (pair.winner==='own'?'Du':rival)+' +'+gap
  }
  if(elapsed>=pair.firstFinishMs&&pair.winner&&!frame.leader)
    return (pair.winner==='own'?'Du':rival)+' im Ziel'
  const {leader,gapM}=frame
  if(!leader)return 'Gleichauf'
  // Before either arrival the two visible lane distances must add up.
  // Never feed display rounding back into the camera, pass or finish.
  const shown=elapsed<pair.firstFinishMs
    ?Math.abs(Number(laneMetres(frame.ownM))-Number(laneMetres(frame.rivalM))):gapM
  return (leader==='own'?'Du':rival)+' +'+replayDistance(shown||gapM)
}

export default function SprintReplay(props:SprintReplayProps){
  // Free-form courses are not sprint presets. Keep their measured length.
  if(props.mode!=='route' && !isSprintDistance(props.distance))return null
  return <ReplayTimeline {...props}/>
}

function ReplayTimeline({points,distance,ms,ghost,rivalLook,externalGhost,userId,path,mode,label='RUNNIT',onGhostClose,ownTime,preciseFinish,preciseTraining}:SprintReplayProps){
  // The set animation is a visual lead-in only. Never pass negative
  // time to the trace, controls, split selection or race clock.
  const leadIn=780
  const [playing,toggle]=useState(false)
  const [stamp,seek]=useState(()=>mode==='duel'&&ownTime&&Number.isFinite(ownTime.current)
    ?Math.max(0,Math.min(ms,ownTime.current)):0)
  const [rate,speed]=useState<ReplayRate>(1)
  // A paused GO after a skipped set is distinct from a seek to zero.
  const [started,markStarted]=useState(false)
  const ready=stamp<0?1+stamp/leadIn:Number(stamp>0||started)
  const pace=replaySpeed(rate,stamp)
  const [cut,recut]=useState(0)
  const theater=useRef<HTMLDialogElement>(null)
  const inline=useRef<HTMLElement>(null)
  const [expanded,expand]=useState(onGhostClose?1:0)
  useLayoutEffect(()=>{
    if(expanded && !theater.current?.open)theater.current?.showModal()
  },[expanded])
  // Follow the same saved runner as the profile (Creator saves, imports
  // and other tabs). Keep look identity stable across the animation frames.
  // A map can be a public route record. Its author is never a key
  // for reading a private local profile, even if the path is missing.
  const onCourse=path?.length>1
  const drawRunner=!onCourse&&mode!=='route'&&!!points&&points.length>=2
  const [revision,reloadLook]=useState(0)
  // Expansion always rechecks the profile, even without a storage event.
  const outfit=useMemo(()=>drawRunner?profileLook(userId):undefined,[drawRunner,userId,expanded,revision])
  useLayoutEffect(()=>{
    if(!drawRunner)return
    const refresh=()=>{
      // The canvas already restores its scene on pageshow. An identical
      // profile must not cancel that work or replace a live WebGL program.
      const next=profileLook(userId)
      if(outfit?matchesArt(outfit,next,null):!next)return
      reloadLook(n=>n+1)
    }
    const storage=(event:StorageEvent)=>{
      if(event.key===null||event.key==='runnit:street:v1:'+JSON.stringify([userId,'runner']))refresh()
    }
    window.addEventListener('runnit:outfit',refresh)
    window.addEventListener('storage',storage)
    window.addEventListener('pageshow',refresh)
    return ()=>{
      window.removeEventListener('runnit:outfit',refresh)
      window.removeEventListener('storage',storage)
      window.removeEventListener('pageshow',refresh)
    }
  },[userId,drawRunner,outfit])
  const model=useMemo(()=>new ReplayStart(),[userId])
  // Opening the replay's own theater must preserve its clock. A different
  // dialog (e.g. sharing the result) makes the inline controls inert.
  useLayoutEffect(()=>{
    if(!playing)return
    function onFocus(event:FocusEvent){
      if(!(event.target instanceof Element))return
      const dialog=event.target.closest('dialog:modal')
      if(dialog && dialog!==theater.current && !dialog.contains(inline.current))model.pause()
    }
    document.addEventListener('focusin',onFocus,true)
    return ()=>document.removeEventListener('focusin',onFocus,true)
  },[model,playing])
  const loading=useSyncExternalStore(model.listen,model.loading,model.loading)
  const pos=useRef(stamp)
  const replayTime=(t:number)=>onCourse||mode==='route'?formatRaceClock(t):t?formatRaceTime(t):'0,00 s'
  const canExpand=!onCourse&&mode!=='route'&&isSprintDistance(distance)
  const pair=useMemo(()=>canExpand&&points&&ghost&&(mode==='ghost'||mode==='duel')
    ?replayComparison(distance,{timeMs:ms,points},ghost):null,[canExpand,points,ghost,mode,distance,ms])
  // Both runners share one clock. Splits and the inline scrubber
  // follow the account runner. Full screen also exposes the other lane.
  const duration=pair?.durationMs??ms
  const firstFinishMs=pair?.firstFinishMs
  // A range input rounds fractional values to its nearest step. Never let
  // the course thumb reach a checkpoint ahead of the playback clock.
  const elapsed=Math.min(duration,Math.max(0,onCourse?Math.floor(stamp):stamp))
  useLayoutEffect(()=>{
    // Never carry the start animation or a rival's longer finish into the
    // local timeline. Follow committed frames and local seeks, not wall time.
    if(mode==='duel'&&ownTime)ownTime.current=Math.min(ms,elapsed)
  },[mode,ownTime,ms,elapsed])
  // Match the precision of the two lane times on the shared clock and
  // the runner's finish split. A few milliseconds can decide the result.
  // The result can remain confirmed after sharing ends. Retain the
  // precision alone, never the other runner's track or longer duration.
  const trainingGhost=mode==='ghost' && !!preciseTraining
  const exact=mode==='duel' ? preciseFinish : mode==='solo' && preciseTraining
  const pairTime=trainingGhost ? comparisonClock(preciseTrainingTime(duration,firstFinishMs))
    : pair ? comparisonClock(preciseDuelFinish(pair.firstFinishMs,duration))
    : exact ? comparisonClock(true) : null
  // Reserve a stable width through the finish, even across 9,999 → 10,000.
  const longClock=pairTime&&pairTime(duration).length>=8
  // Keep the moving clock stable. At either recorded finish show exactly
  // the value on that runner's time card, including significant milliseconds.
  const clockTime=trainingGhost && (elapsed===firstFinishMs || elapsed===duration)
    ? trainingTime(elapsed) : pairTime&&elapsed>0?pairTime(elapsed):replayTime(elapsed)
  const launch=useMemo(()=>canExpand&&points?replayLaunch(points):undefined,[canExpand,points])
  const stops=useMemo(()=>onCourse&&points?courseStops(points,distance,ms):[],[onCourse,points,distance,ms])
  const splits=useMemo(()=>onCourse||!points||points.length<2?[]:replaySplits(points,distance,ms),[onCourse,points,distance,ms])
  const sections=useMemo(()=>points?sectionTimes(splits,points):[],[splits,points])
  const paired=useMemo(()=>pair&&ghost
    ?pairedSections(sections,sectionTimes(replaySplits(ghost.points,distance,ghost.timeMs),ghost.points))
    :[],[pair,ghost,distance,sections])
  const trainingFocus=useMemo(()=>mode==='duel'&&pair?.winner==='rival'
    ?strongestGain(paired,'other'):null,[mode,pair,paired])
  const gain=useMemo(()=>trainingFocus??strongestGain(paired),[trainingFocus,paired])
  const rivalLabel=mode==='duel'?'Rivale':'Ghost'
  // The section compares two complete recorded intervals, even if the
  // runner with the faster split is still behind on the playback clock.
  const comparisons=useMemo(()=>paired.map(row=>{
    const {duration,other,gapCs,faster}=row
    const lead=gapCs===null?'Teilzeit fehlt':!gapCs?'Zeitgleich':
      (faster==='own'?'Du':rivalLabel)+' '+formatRaceTime(gapCs*10)+' schneller'
    return {...row,lead,a:duration===null?null:formatRaceTime(duration),b:other===null?null:formatRaceTime(other)}
  }),[paired,rivalLabel])
  const currentSection=comparisons.find((row,i)=>elapsed>=row.from&&(elapsed<row.to||i===3))
  const sectors=useMemo(()=>{
    if(paired.length)return []
    const rows=sections.flatMap(row=>row.duration===null?[]:[{...row,duration:row.duration}])
    if(rows.length!==4)return []
    const best=Math.min(...rows.map(row=>raceCentiseconds(row.duration)))
    const slowest=Math.max(...rows.map(row=>row.duration))
    const tied=best===raceCentiseconds(slowest)
    return rows.map(row=>({...row,fastest:!tied&&best===raceCentiseconds(row.duration),
      width:row.duration/slowest*100+'%'}))
  },[sections,paired])
  const pausedLeadIn=!playing&&stamp<0
  // Attach the transport before paint. A seek or pause must retire an
  // old animation callback before it can overwrite the requested split.
  useLayoutEffect(()=>watchReplay({
    model,position:pos,displayed:stamp,playing,duration,firstFinishMs,rate,expanded:()=>!!theater.current?.open,seek,
    stop:finished=>{
      toggle(false)
      if(finished&&(rate===.25||rate==='start'))speed(1)
    }
  }),[model,playing,rate,duration,firstFinishMs,cut,pausedLeadIn])
  if(!points || points.length<2)return <p>Keine vollständige Spur für das Replay.</p>
  // Use one observation for the lead, both readouts and both poses.
  const frame=pair?.at(elapsed)
  const course=onCourse?courseReplayFrame(points,stops,elapsed):null
  const m=course?.m??frame?.ownM??launch?.metersAt(elapsed)??atTime(points,elapsed)
  const progress=lanePosition(m,distance,elapsed>=ms)
  const position=pair&&frame?comparisonLabel(pair,frame,elapsed,rivalLabel,trainingGhost):canExpand?progress.label:course?.label??replayDistance(m)
  const spokenPosition=canExpand&&!pair?progress.spoken:position
  const jump=(time:number)=>{
    toggle(false)
    markStarted(false)
    if(rate==='start')speed(1)
    pos.current=time
    seek(time)
  }
  function startTime(){
    return outfit&&theater.current?.open&&!model.unavailable&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches?-leadIn:0
  }
  function slowMotion(part:'start'|'finish'|'pass'){
    if(part==='pass'){
      if(pair?.passMs==null)return
      pos.current=Math.max(0,pair.passMs-750)
    }else pos.current=part==='start'?startTime():Math.max(0,(firstFinishMs??ms)-1500)
    seek(pos.current)
    markStarted(true)
    speed(part==='start'?'start':.25)
    recut(n=>n+1)
    toggle(true)
  }
  const jumpDistance=(target:number)=>{
    const time=launch?.timeAt(target)??crossing(points,distance,ms,target)
    if(time!==null)jump(time)
  }
  const readout=<span>{clockTime} · {position}</span>
  function play(){
    if(playing)return model.pause()
    if(elapsed>=duration||(stamp===0&&!started)){
      markStarted(true)
      pos.current=startTime()
      seek(pos.current)
    }
    toggle(true)
  }
  const nextPace=nextReplaySpeed(pace,canExpand)
  const tempoHint='Aktuell '+tempo(pace)+', nächstes Tempo '+tempo(nextPace)
  const finishHint=pair
    ?'Springt 1,5 Sekunden vor den ersten Zieleinlauf und spielt mit Vierteltempo ab.'
    :'Springt 1,5 Sekunden vor den Zieleinlauf und spielt mit Vierteltempo ab.'
  const controls=<>
    {onCourse?<>
      <RouteTrace path={path} progress={m}/>
      {stops.length>0&&<div className="st-cuts st-course-stops" aria-label="Zur Streckenposition springen" role="group">
        {stops.map((stop,i)=><button type="button" key={i} onClick={()=>jump(stop.time)}
          aria-current={elapsed>=stop.time&&(!stops[i+1]||elapsed<stops[i+1].time)?'step':undefined}
          aria-description={replayDistance(stop.m)+' · '+replayTime(stop.time)}>
          {i===0?'Start':i===4?'Ziel':i*25+' %'}
        </button>)}
      </div>}
    </>:<>
      {pair&&frame&&ghost?<PairLane training={trainingGhost} externalGhost={externalGhost} rivalLook={rivalLook} frame={frame} model={model} ready={ready} expanded={expanded>0} outfit={outfit} distance={distance}
        goTo={jumpDistance} jumpToTime={jump} mode={mode==='duel'?'duel':'ghost'} pair={pair} elapsed={elapsed} ownMs={ms} rivalMs={ghost.timeMs}/>:
        <SprintLane model={model} ready={ready} follow={canExpand&&!expanded} expanded={expanded>0} outfit={outfit} m={m} distance={distance} progress={progress} goTo={jumpDistance}/>}
      <div className="st-cuts" aria-label="Zur Zwischenzeit springen" role="group">
        {splits.map((split,index)=>{
          const next=splits[index+1]
          const time=pairTime&&split.m===distance
            ? (trainingGhost?trainingTime(split.time):pairTime(split.time)) : replayTime(split.time)
          return <button key={index} onClick={()=>jump(split.time)} data-time-chars={time.length}
            aria-current={elapsed>=split.time&&(!next||elapsed<next.time)?'step':undefined}>
            <small>{String(split.m).replace('.',',')} m</small>
            <span>{time}</span>
          </button>
        })}
      </div>
    </>}
    <div className="st-transport">
      <button aria-label={playing?'Pause':'Replay starten'} onClick={play}>{playing?<Pause/>:<Play/>}</button>
      <input type="range" min={0} max={duration} step={1} aria-label="Zeit im Replay"
        style={{backgroundSize:(elapsed/duration*100)+'% 6px,100% 6px'}}
        aria-valuetext={clockTime+' · '+spokenPosition} value={elapsed} onChange={e=>jump(Number(e.target.value))}/>
      <button aria-label="Wiedergabetempo" aria-description={tempoHint} title={tempoHint}
        onClick={()=>speed(nextPace)}>{tempo(pace)}</button>
      {expanded>0&&<button className="st-slo" aria-label="Start in Zeitlupe" title="Start und erste 1,5 Sekunden mit Vierteltempo"
        onClick={()=>slowMotion('start')}>Start<small>0,25×</small></button>}
      <button className="st-slo" aria-label="Zielsprint in Zeitlupe" aria-description={finishHint} title={finishHint}
        onClick={()=>slowMotion('finish')}>Ziel<small>0,25×</small></button>
    </div>
    {!expanded&&gain&&<button type="button" className="st-gain" data-training-focus={trainingFocus?true:undefined}
      aria-current={!playing&&stamp===gain.from?'time':undefined}
      aria-description={trainingFocus?'Hier hat der Rivale am meisten Zeit gewonnen. Zu deinem Abschnittsanfang springen und pausieren.':
        'Dein größter Zeitgewinn gegenüber dem '+(mode==='duel'?'Rivalen':'Ghost')+'. Zum Abschnittsanfang springen und pausieren.'}
      onClick={()=>jump(gain.from)}>
      <span><span><b>{gain.label} m</b> <small>{trainingFocus?'Trainingsfokus':'Hinspringen'}</small></span>
        <strong>{trainingFocus?'Rivale':'Du'} {formatRaceTime(gain.gainCs*10)} schneller</strong></span>
      <ChevronsRight size={19} aria-hidden/>
    </button>}
    <span className="st-reconstruction">{onCourse?'Rekonstruktion':'Illustration'} · Zwischenwerte interpoliert{pair&&(mode==='duel'||externalGhost)&&!rivalLook?' · Look des Rivalen privat':''}</span>
  </>
  return <>
    {!onGhostClose&&<section ref={inline} className="st-timeline aero-glass" style={expanded?{height:expanded}:undefined}>
      <div className="st-readout">
        {!canExpand?<small><Play size={14} fill="currentColor" aria-hidden/>Replay</small>:
          <button type="button" className="st-expand" aria-label="Replay vergrößern" aria-haspopup="dialog"
            onClick={e=>{e.currentTarget.focus({preventScroll:true});expand(inline.current?.offsetHeight||1)}}>
            <Maximize2 size={17} aria-hidden/> Replay
          </button>}
        {readout}
      </div>
      {!expanded&&controls}
    </section>}
    {canExpand&&<dialog className="st-theater" ref={theater} aria-label={onGhostClose?'Ghost-Replay':'Sprint-Replay'} onClose={()=>{
      if(onGhostClose)return onGhostClose()
      if(pos.current<0)jump(0)
      expand(0)
    }}>
      {expanded>0&&<section className="st-timeline">
        <div className="st-cut-title">
          <div><small>{label} · {distance} m</small><h2>{onGhostClose?'Ghost-Replay':'Sprint Replay'}</h2></div>
          {pair?.passMs!=null&&<button type="button" className="st-pass aero-glass"
            aria-label="Überholszene in Zeitlupe" aria-description="Zum ersten geschätzten Führungswechsel im Replay. Vierteltempo."
            title="Geschätzter Führungswechsel in Zeitlupe" onClick={()=>slowMotion('pass')}>
            Überholszene
            <span aria-hidden><Play size={12} fill="currentColor"/>0,25×</span>
          </button>}
          <button type="button" aria-label="Replay schließen" className="st-close aero-glass" onClick={()=>theater.current?.close()}><X/></button>
        </div>
        <div role="status" className="sr-only">{stamp<0&&loading?'3D-Start wird geladen.':''}</div>
        <div className="st-clock" data-set={stamp<0} data-pair={!!pair} data-long={longClock??undefined}><b>{clockTime}</b><span>{stamp<0?(loading?'3D lädt …':ready<.45?'Startposition':'Fertig'):position}</span></div>
        {controls}
        {currentSection&&comparisons.some(row=>row.a||row.b)&&
          <section className="st-sectors st-pair-times" aria-label="Abschnittszeiten im Vergleich">
            <h3 className="st-pair-insight">{currentSection.label} m <strong>{currentSection.lead}</strong></h3>
            <div><small>Abschnitt</small><span>Du</span><span>{rivalLabel}</span>
              <i aria-hidden>Du</i><i aria-hidden>{rivalLabel}</i></div>
            {comparisons.map(row=>{
              const {label,from,a,b,faster}=row
              const lead=row.gapCs===null?'Vergleich offen. Zu wenige Messpunkte':row.lead
              return <button type="button" key={label} aria-current={row===currentSection?'step':undefined}
                data-time-chars={Math.max(a?.length??0,b?.length??0)}
                aria-label={label+' Meter. Du '+(a??'ohne Teilzeit')+', '+rivalLabel+' '+(b??'ohne Teilzeit')+'. '+lead+'. Zum Abschnitt springen'}
                onClick={()=>jump(from)}>
                <span>{label} m</span>
                <b data-faster={faster==='own'}>{faster==='own'&&<Flag size={13} aria-hidden/>}{a??'Lücke'}</b>
                <b data-faster={faster==='other'}>{faster==='other'&&<Flag size={13} aria-hidden/>}{b??'Lücke'}</b>
              </button>
            })}
          </section>}
        {sectors.length>0&&<section className="st-sectors" aria-label="Abschnittszeiten">
          <div><h3>Abschnitte</h3><span>{sectors.some(s=>s.fastest)?<><Flag size={14} aria-hidden/> Schnellste Zeit</>:'Zeitgleich'}</span></div>
          {sectors.map((sector,i)=><button type="button" key={sector.label} data-fast={sector.fastest}
            aria-label={sector.label+' Meter, '+replayTime(sector.duration)+(sector.fastest?', schnellste Zeit':'')+'. Zum Abschnitt springen'}
            aria-current={elapsed>=sector.from&&(elapsed<sector.to||i===3)?'step':undefined}
            onClick={()=>jump(sector.from)}>
            <span>{sector.label} m</span><i><i style={{width:sector.width}}/></i>
            <b>{sector.fastest&&<Flag size={14} aria-hidden/>}{replayTime(sector.duration)}</b>
          </button>)}
        </section>}
      </section>}
    </dialog>}
  </>
}
