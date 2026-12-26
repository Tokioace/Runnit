import { lazy, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronsRight, Crown, Trophy, Volume2, VolumeX, Clapperboard, Camera, Pause, Play, RotateCcw, X, Zap } from 'lucide-react'
import { raceSoundAllowed, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio'
import { startCall, announce } from '../motion/announcer'
import { requestedSprint } from '../../lib/sprintDistance'
import { raceForeground } from '../../lib/raceForeground'
import type { Point } from '../geometry'
import type { TrackAthlete } from '../motion/studio/teamStadium'
import { profileLook, matchesArt, type Look } from '../motion/settings'
import { openTrack } from '../motion/introTrack'
import Runner from '../motion/Runner'
import ReplayRunner from '../motion/ReplayRunner'
import { ReplayStart } from '../motion/replayClock'
import RouteTrace from '../RouteTrace'
import { Celebration, primeStadium } from './Celebration'
import GhostStart, { type Trial } from './GhostStart'
import { cityMode } from '../city/mode'
import { demoDistance, duelFrame, exhibitionFrame, ghosts, stadiumPositions, winMargin } from './ghostTrial'
import { SprintNumber, Wordmark } from './Home'
import './timing.css'
import './preview.css'

// Keep the fictional roster out of the account and guest preview modules.
const CityStart=import.meta.env.MODE==='street'?lazy(()=>import('../city/CityStart')):GhostStart

type PreviewProps = { distance:number, path?:Point[], userId?:string }

// The local demo reuses the film rig. Its clock only advances while the
// preview is running. Context loss and reduced motion keep a still reference.
type DemoFrame={distance:number, elapsed:number, rivalElapsed:number, leadM:number, remaining:number, stadium:boolean, photo:boolean}
function render(track:NonNullable<ReturnType<typeof openTrack>>,node:HTMLCanvasElement,frame:DemoFrame,wide:boolean,athlete?:TrackAthlete) {
  const {stadium,elapsed}=frame
  // Reframe both lanes with a wider lens surface on rotation. Keep
  // the same pixel budget and the same pose, even when paused.
  const w=stadium?(wide?640:480):260
  if(node.width!==w){
    node.width=w
    node.height=stadium?(wide?690:920):430
  }
  if(stadium)track.paint(4,elapsed,{...frame,athlete})
  else track.paintGhost(frame.rivalElapsed,athlete,
    Math.max(0,frame.distance-frame.remaining+frame.leadM),frame.distance)
  if(athlete&&!athlete.live){
    delete node.dataset.team
    delete node.dataset.live
  }
}
// For a custom kit, use the same full profile pass as recorded runs.
// An unavailable team device may only show a matching pre-rendered
// sheet. Avoid reopening failed 3D contexts in a retry loop.
function LocalPacer({look,meters,offset,ghost,distance,still,sheetOnly,stadium}:{sheetOnly:boolean,look:Look,meters:number,offset:number,ghost:boolean,distance:number,still:boolean,stadium:boolean}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const [clock]=useState(()=>new ReplayStart())
  return <div className="demo-local-pacer" data-runner={ghost?'ghost':'self'}
    style={{transform:'translateX('+offset+'%)'}}>
    <ReplayRunner compact={still||sheetOnly} look={look} m={meters} ready={1}
      stillLane={still&&stadium?(ghost?'ghost':'self'):undefined}
      model={clock} distance={distance} canvas={canvas} sheetOnly={sheetOnly}/>
  </div>
}
// Recycle a ten-metre strip. The poses, paint and line all use the
// playback distance, so a pause or a seek never leaves motion running.
function LanePaint({center,finish,distance}:{center:number,finish:number,distance:number}){
  return <div className="demo-lane-paint">
    {[0,2,4,6,8].map(m=>{
      const ahead=(m-center%10+15)%10-5
      // Leave the finish stripe on its own and keep the runout clear.
      if(Math.round(center+ahead)>=distance)return null
      return <i key={m} style={{transform:'translateX('+ahead*35/1.7+'%)'}}/>
    })}
    {Math.abs(finish)<60&&<b style={{transform:'translateX('+finish+'%)'}}/>}
  </div>
}
function Pacer({userId,opponent,...frame}:DemoFrame & {userId?:string,opponent?:Look}) {
  const iceId=useId()
  const {leadM}=frame
  const canvas=useRef<HTMLCanvasElement>(null)
  const track=useRef<ReturnType<typeof openTrack>>(null)
  const athlete=useRef<TrackAthlete>()
  const latest=useRef(frame)
  const wide=useRef(false)
  const [look,wear]=useState(()=>profileLook(userId))
  const [substitute,show]=useState<'still'|'motion'|null>('still')
  useLayoutEffect(()=>{
    function sync(){
      const next=profileLook(userId)
      wear(current=>current&&matchesArt(current,next,null)?current:next)
    }
    window.addEventListener('runnit:outfit',sync)
    window.addEventListener('storage',sync)
    window.addEventListener('pageshow',sync)
    sync()
    return ()=>{
      window.removeEventListener('runnit:outfit',sync)
      window.removeEventListener('storage',sync)
      window.removeEventListener('pageshow',sync)
    }
  },[userId])
  useLayoutEffect(()=>{
    const node=canvas.current!
    const media=window.matchMedia('(prefers-reduced-motion: reduce)')
    const layout=window.matchMedia('(min-width:540px) and (max-height:500px)')
    let request:AbortController|undefined
    const fallback=()=>show(media.matches?'still':'motion')
    function orient(){
      wide.current=layout.matches
      if(track.current&&node.dataset.live){
        render(track.current,node,latest.current,wide.current,athlete.current)
        if(!node.dataset.live)fallback()
      }
    }
    function activate(){
      node.dataset.live='true'
      orient()
      if(node.dataset.live)show(null)
    }
    function close(){
      request?.abort()
      athlete.current?.close()
      athlete.current=undefined
      delete node.dataset.team
      delete node.dataset.live
      track.current?.close()
      track.current=null
    }
    function lost(event:Event){
      // Opt in to browser restoration. The CSS fallback stays visible until rebuilt.
      event.preventDefault()
      close()
      fallback()
    }
    async function fit(look:Look,controller:AbortController){
      const {signal}=controller
      try{
        const {openSavedAthlete}=await import('../motion/studio/savedAthlete')
        if(signal.aborted)return
        const runner=await openSavedAthlete(node,look,controller)
        if(!runner)return
        if(signal.aborted){runner.close();return}
        athlete.current=runner
        activate()
        if(runner.live)node.dataset.team=look.model===1?'Zoe':'Zak'
      }catch{
        if(!signal.aborted){close();fallback()}
      }
    }
    function prepare(){
      close()
      fallback()
      if(media.matches||!look||opponent||cityMode)return
      try{track.current=openTrack(node,look,true)}
      catch{return}
      if(track.current){
        request=new AbortController()
        void fit(look,request)
      }
    }
    orient()
    prepare()
    layout.addEventListener('change',orient)
    media.addEventListener('change',prepare)
    node.addEventListener('webglcontextlost',lost)
    node.addEventListener('webglcontextrestored',prepare)
    return ()=>{
      layout.removeEventListener('change',orient)
      media.removeEventListener('change',prepare)
      node.removeEventListener('webglcontextlost',lost)
      node.removeEventListener('webglcontextrestored',prepare)
      close()
    }
  },[look,opponent])
  useLayoutEffect(()=>{
    latest.current=frame
    if(track.current && canvas.current?.dataset.live){
      render(track.current,canvas.current,frame,wide.current,athlete.current)
      if(!canvas.current.dataset.live)show('motion')
    }
  },[frame.distance,frame.elapsed,frame.rivalElapsed,frame.stadium,frame.leadM,frame.remaining,frame.photo])
  const approach=Math.min(1,Math.max(0,1-leadM/2.08))
  const local=!!substitute
  const sheetOnly=!opponent&&!cityMode&&substitute==='motion'
  const meters=Math.max(0,frame.distance-frame.remaining)
  const rival=Math.max(0,Math.min(frame.distance,meters+leadM))
  // Keep the relative positions even in the still view and after one
  // athlete crosses the line. Only the progress bars stop at the stripe.
  const {gap,offset}=stadiumPositions(frame.stadium?leadM:0,frame.remaining)
  // The reduced-motion poses come from opposite strides near foot contact.
  // Their fixed samples never feed the clock or the lane positions.
  const still=substitute==='still'
  const backPose=frame.stadium?14.83:17
  const ice=local&&look&&frame.stadium&&!opponent&&!cityMode
  return <div className="demo-pacer" data-stadium={frame.stadium} data-substitute={substitute??undefined}
    data-ice={ice||undefined} aria-hidden style={{
    transform:'translateX('+Math.round(approach*12)+'%) scale('+(1+.48*approach)+')',
    '--demo-ice':ice?'url("#'+iceId+'")':undefined,
  } as React.CSSProperties}>
    <canvas ref={canvas}/>
    {/* Apply the stadium's blue palette to the simulated double only.
        Preserve luminance detail, alpha, the runner's own kit and the floor. */}
    {ice&&<svg width="0" height="0" style={{position:'absolute'}} focusable="false">
      <defs><filter id={iceId} colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="
          .27 .90 .09 0 -.13
          .23 .77 .08 0  .25
          .14 .46 .05 0  .64
           0   0   0  1   0"/>
      </filter></defs>
    </svg>}
    {look&&frame.stadium&&substitute==='motion'&&<LanePaint center={meters+leadM/2} finish={offset} distance={frame.distance}/>}
    {local&&look&&<LocalPacer sheetOnly={sheetOnly} ghost stadium={frame.stadium} distance={frame.distance} still={still} look={opponent??look} offset={gap} meters={still?backPose:rival}/>}
    {local&&!look&&<span className="st-profile-marker"/>}
    {local&&look&&frame.stadium&&<>
      <LocalPacer sheetOnly={sheetOnly} ghost={false} stadium distance={frame.distance} still={still} look={look} offset={-gap} meters={still?14.23:meters}/>
      <span className="demo-lane-name" data-lane="ghost">Ghost</span>
      <span className="demo-lane-name" data-lane="self">Du</span>
    </>}
  </div>
}

// Cosmetic clock only. The preview has no sensor, race, ticket or persistence API.
function Playback({distance,path,userId,exit,trial}:PreviewProps & {exit:()=>void;trial?:Trial}) {
  const {search,state}=useLocation()
  const go=useNavigate()
  const guestDemo=!trial&&!path&&state?.fromGuestHome===true
  const [stadium,setStadium]=useState(()=>!!trial||new URLSearchParams(search).get('view')==='stadium')
  const full=!trial&&!path&&new URLSearchParams(search).get('start')==='1'
  const [entry,enter]=useState(()=>full||(!trial&&!path&&new URLSearchParams(search).get('finale')==='1'))
  const [localSound,enable]=useState(raceSoundAllowed)
  const soundAllowed=raceSoundAllowed()
  const sound=soundAllowed&&(trial?.sound??localSound)
  const [photo,closeUp]=useState(false)
  const [paused,pause]=useState(false)
  const reaction=trial?.ms??0
  const [time,draw]=useState(trial?3000+reaction:0)
  const position=useRef(time)
  const challenge=trial?.rival??trial?.rematch
  const runMs=challenge?.runMs??(path?10000:1250+distance*114)
  const end=3000+runMs+reaction
  // A paused scrub can inspect the precise finish frame without leaving the film.
  const finished=time>=end&&!(photo&&paused)
  const pressedAtFinish=useRef<boolean>()
  const guestFinish=guestDemo&&finished
  const returnToSolo=finished&&!trial&&!path&&state?.fromPicker===true&&state.fromSoloPicker===true
  const counting=time<3000
  const countdownVoice=useRef<()=>void>()
  useLayoutEffect(()=>{
    if(paused||finished||entry)return
    const foreground=raceForeground()
    // Capacitor can suspend a still-visible WebView. Drop this clock
    // immediately, even when pause and resume arrive in the same task.
    const interrupt=()=>{
      if(foreground.visible())return
      cancelAnimationFrame(frame)
      countdownVoice.current?.()
      countdownVoice.current=undefined
      pause(true)
    }
    let frame=0
    if(!foreground.visible())return interrupt()
    const start=performance.now()
    const offset=position.current
    let last=start
    const tick=(now:number)=>{
      const next=Math.min(end,offset+Math.max(0,now-start)*(photo?.25:1))
      if(now-last>=31||next===end){
        last=now
        position.current=next
        draw(next)
      }
      if(next<end)frame=requestAnimationFrame(tick)
    }
    const unsubscribe=foreground.subscribe(interrupt)
    frame=requestAnimationFrame(tick)
    return ()=>{cancelAnimationFrame(frame);unsubscribe()}
  },[paused,finished,end,photo,entry])
  useEffect(()=>{
    if(entry||paused||!sound||finished||photo||position.current>=3000||!raceForeground().visible())return
    const ctx=sharedRaceAudioContext()
    if(!ctx)return
    const goAt=ctx.currentTime+(3000-position.current)/1000
    countdownVoice.current=startCall(ctx,goAt,full&&position.current===0)
    return ()=>{countdownVoice.current?.();countdownVoice.current=undefined}
  },[entry,paused,sound,finished,photo,full])
  const clipDuration=1500
  const finishClip=end-clipDuration
  function seek(ms:number,slow:boolean,freeze=false){
    position.current=ms
    draw(ms)
    closeUp(slow)
    pause(freeze)
  }
  const phase=counting?'countdown':finished?'finished':'running'
  const duel=trial&&duelFrame(time-3000,runMs,reaction,trial.ghost.ms)
  const fraction=duel?.fraction??Math.max(0,(time-3000)/runMs)
  const frame=duel??exhibitionFrame(fraction,runMs)
  const {progress,lead}=frame
  const count=3-Math.floor(time/1000)
  const total=Math.round(distance)
  const seconds=Math.max(0,time-3000)/1000
  // Synthetic split at the same progress. The ghost pulls ahead, then tires.
  const gap='gap' in frame?frame.gap:frame.delta/1000
  const won=!duel||duel.result==='win'
  const drawGame=duel?.result==='draw'
  const outcome=duel?.result
  useEffect(()=>{
    if(!finished||!outcome||outcome==='win'||photo||!sound||!raceSoundAllowed()||document.hidden)return
    const ctx=sharedRaceAudioContext()
    if(ctx?.state==='running')return announce(ctx,outcome,.13)
  },[finished,photo,outcome,sound])
  const speed=distance*3600/runMs*(1-(1-fraction)**4*(1-6*fraction))
  const clock=seconds.toFixed(photo&&!finished?3:2).replace('.',',')
  const sprintClock=phase==='running'&&!entry&&!trial&&!path&&!photo
  const timer=<div className="runnit-ghost-timer">{clock}<small> s</small></div>
  const progressBar=<div className={trial?"sr-only":"runnit-ghost-progress"} role="progressbar" aria-label="Vorschau" aria-valuenow={Math.floor(progress*100)}>
    <span style={{width:progress*100+'%'}}/>
  </div>
  const range=<>
    {!trial&&<div className="demo-ends"><span>{path?'Start':'0 m'}</span>
      <span>{path?'Ziel':total+' m'}</span></div>}
    {progressBar}
  </>
  function audioButton(){
    if(!sound)primeStadium()
    if(sound)trial?.stopGo()
    if(trial)trial.mute(!sound)
    else enable(!sound)
  }
  // Only the distance crosses into the picker. Replace the control at
  // the finish so a finger held over the old layout can't select it.
  const soloButton=(guestDemo||returnToSolo)&&<button key={finished?'solo':'solo-preview'}
    className={guestFinish?'aero-cta demo-slow demo-solo':'aero-button'}
    aria-label={guestFinish?undefined:'Zum Solo über '+distance+' m'}
    aria-description={guestDemo?'Öffnet die Rennwahl. Zum Laufen ist eine Anmeldung nötig.':undefined}
    onClick={guestDemo?()=>go('/races?mode=solo&distance='+distance,{replace:true,state:{fromDemoSolo:true}}):exit}>
    {guestFinish?<><span>{distance} <span>m</span> selbst laufen</span><ChevronsRight aria-hidden/></>:'Zum Solo'}
  </button>
  return <section onPointerDown={event=>{
    if(event.isPrimary)pressedAtFinish.current=finished
    if(sound&&!finished)primeStadium()
  }} className="sr-preview" data-trial={outcome} data-sprint={phase} data-paused={paused} data-photo={photo&&!finished} aria-label={trial?"Ghost-Duell":"Rennvorschau"}>
    <header>
      <Wordmark/>
      <button className="aero-button demo-sound" aria-label="Stadionton" aria-pressed={sound} disabled={!soundAllowed}
        onClick={audioButton}>{sound?<Volume2 size={19}/>:<VolumeX size={19}/>}</button>
      {!path&&!finished&&<button className="aero-button demo-camera" aria-label="3D-Kamera" aria-pressed={stadium}
        onClick={()=>setStadium(value=>!value)}><Camera size={18}/>3D</button>}
      <button className="aero-button" aria-label="Vorschau schließen"
        aria-description={guestDemo?'Zurück zu Home':undefined} onClick={exit}><X/></button>
    </header>
    {sprintClock?<div className="demo-clock-row">
      <div className="demo-label">
        <span>DEMO · SPRINT</span><i> · </i><b>{total} m</b>
      </div>
      {timer}
    </div>:<div className="demo-label">{trial?'ARCADE · '+trial.ghost.name.toUpperCase():'DEMO · '+(path?'STREET ROUTES':photo&&!finished?'ZIEL · 0,25×':'SPRINT')} · {total} m</div>}
    {entry?<div className="demo-entry">
      <h1 className="aero-title">{full?'Sprint':'Zielsprint'}</h1>
      <p>{full?'Mit Arcade-Stimme gegen den Ghost':'Die letzten 20 Meter gegen den Ghost'}</p>
      <button className="aero-cta" onClick={()=>{
        if(sound)primeStadium()
        if(full){enter(false);return}
        let lo=0,hi=1
        for(let i=0;i<18;i++){
          const mid=(hi+lo)/2
          if(distance*mid*(1-(1-mid)**5)<distance-20)lo=mid
          else hi=mid
        }
        enter(false)
        seek(3000+hi*runMs,false)
      }}><Play size={22} fill="currentColor"/> {full?'Rennen starten':'Finale ansehen'}</button>
    </div>:counting?<div className="demo-count">
      <div className="race-arcade-caption">{count===2?'Ready':count===1?'Set':'Start in'}</div>
      <div className="race-arcade-time-ring">
        <Runner userId={userId} className="st-clock-runner" portrait/>
        <div className="race-arcade-number" key={count}>{count}</div>
      </div>
    </div>:finished?<div className="demo-finish" data-victory={!path&&won}>
      {won&&<Celebration preview kind={path?'finish':'win'} userId={userId} sound={sound} auto={!photo} repeatable/>}
      {path?<><h1 className="aero-title">Im Ziel!</h1><p>Vorschau beendet · {total} m</p></>:<>
        <div className="demo-verdict" role="status" data-guest={guestDemo||undefined}>
          {guestDemo?<><h1 className="aero-title">Demo-Ziel</h1>
            <SprintNumber distance={total}/>
            <span className="sr-only">Demozeit {clock} Sekunden</span>
          </>:<>
            {won&&<Crown size={37} fill="currentColor" aria-hidden/>}
            <h1 className="aero-title">{won?'Sieg!':drawGame?'Remis':'Ghost siegt'}</h1>
            <b>{trial?reaction:clock}<em>{trial?' ms':' s'}</em></b>
          </>}
        </div>
        <p className="demo-margin">{won&&!guestDemo&&<Trophy size={19} aria-hidden/>}
          {duel?(won?winMargin(-duel.delta,trial.streak,reaction,trial.best):drawGame?'Auf die Millisekunde gleich!':duel.delta+' ms zurück · Ziel unter '+trial.ghost.ms+' ms')
            :guestDemo?Math.abs(gap).toFixed(2).replace('.',',')+' s vor dem Ghost'
            :'Ghost geschlagen · '+Math.abs(gap).toFixed(2).replace('.',',')+' s vorn'}
        </p>
      </>}
      {challenge?<div className="demo-board aero-glass">
        <div><span>Deine Demozeit</span><strong>{seconds.toFixed(3).replace('.',',')} s</strong></div>
        <div><span>{challenge.ghost.name}</span><strong>{(challenge.target/1000).toFixed(3).replace('.',',')} s</strong></div>
      </div>:trial?<div className="demo-board aero-glass">
        <div><span>Dein Start</span><strong>{reaction} ms</strong><i style={{width:90*Math.min(reaction,trial.ghost.ms)/reaction+'%'}}/></div>
        <div><span>{trial.ghost.name} · Ghost</span><strong>{trial.ghost.ms} ms</strong><i style={{width:90*Math.min(reaction,trial.ghost.ms)/trial.ghost.ms+'%'}}/></div>
      </div>:!path&&<div className="demo-board aero-glass">
        <div><span>{guestDemo?'Demozeit':'Deine Demozeit'}</span><strong>{clock} s</strong><i/></div>
        <div><span>Ghost</span><strong>{(seconds-gap).toFixed(2).replace('.',',')} s</strong><i style={{width:(seconds/(seconds-gap))*90+'%'}}/></div>
      </div>}
    </div>:<>
      {!sprintClock&&timer}
      <div className="runnit-ghost-distance">
        {path ? <>{Math.floor(total*progress)} / {total} m</> :
          <div className="demo-splits">
            <div><span>Distanz</span>{demoDistance(total*progress)}</div>
            {trial?<div><span>Dein Start</span>{reaction} ms</div>:<div><span>Tempo</span>{speed.toFixed(1).replace('.',',')} km/h</div>}
            {'label' in frame?<div>
              <span>{frame.ahead===undefined?'Zum Ghost':frame.ahead?'Vorsprung':'Rückstand'}</span>
              <b data-lead={frame.ahead}>{frame.label.replace(/^[+−]/,'')}</b>
            </div>:<div><span>Zum Ghost</span>
              <b data-lead={drawGame?undefined:won}>{drawGame?'Gleich':(won?'+':'−')+Math.abs(frame.delta)+' ms'}</b>
            </div>}
          </div>}
      </div>
      {!path&&<Pacer key={userId} distance={distance} opponent={challenge?.look} photo={photo} remaining={distance*(1-progress)} stadium={stadium} elapsed={seconds-reaction/1000} rivalElapsed={trial?Math.max(0,seconds-trial.ghost.ms/1000):seconds} leadM={lead*distance} userId={userId}/>}
      <div className="demo-road" aria-hidden><i/><i/><i/></div>
      {path&&<div className="aero-glass demo-path"><RouteTrace path={path} progress={distance*progress}/></div>}
      {photo&&<label className="demo-jog">
        <span>Zielsprint</span>
        <input aria-label="Zeitlupe spulen" type="range" min={finishClip} max={end} step={1}
          style={{"--played":(time-finishClip)*100/clipDuration+"%"} as React.CSSProperties} value={Math.round(time)} aria-valuetext={clock+' Sekunden'} onChange={e=>seek(e.currentTarget.valueAsNumber,true,true)}/>
      </label>}
      {trial&&<div className="gt-split" aria-hidden="true">
        <span>Du</span><div><i style={{width:progress*100+'%'}}/></div>
        <span>{challenge?.ghost.name??'Ghost'}</span><div><i style={{width:duel.rival*100+'%'}}/></div>
      </div>}
      {sprintClock?<div className="demo-range">{range}</div>:range}
    </>}
    <footer data-guest={guestFinish||undefined} data-guest-solo={guestDemo&&!finished||undefined}
      onClickCapture={event=>{
        // A touch release can be retargeted to a different button under the finger.
        // Keyboard and assistive activation have no preceding pointer press.
        if(event.detail>0&&finished&&pressedAtFinish.current===false){
          event.preventDefault()
          event.stopPropagation()
        }
        pressedAtFinish.current=undefined
      }}>
      <p>{trial?finished?<span className="gt-total">
        {!challenge&&<span className="gt-medals">
          <span aria-hidden="true">{ghosts.map(({name},i)=><Crown key={name} size={14} fill={i<trial.crowns?'currentColor':'none'}/>)}</span>
          <span aria-hidden="true">{trial.crowns}/{ghosts.length} Ghosts</span>
          <span className="sr-only">{trial.crowns} von {ghosts.length} Ghosts besiegt.</span>
        </span>}
        <span>Sitzungsbestzeit {trial.best} ms</span>
      </span>:photo?'Zielsprint · 0,25×':'Simulation · Gleiches Tempo ab dem Start':
        (path?'Zeitraffer · ':'')+'Ohne GPS · Keine Wertung oder Speicherung'}</p>
      {finished&&trial&&<button className="aero-cta demo-slow" onClick={trial.retry}><RotateCcw/> Revanche</button>}
      {guestFinish&&soloButton}
      {guestFinish&&<button key="challenge" className="aero-button" aria-label="Reaktion testen" onClick={()=>{
        go('/demo?distance='+distance+'&duel=1',{replace:true,state:{fromGuestHome:true,demoMuted:!sound}})
      }}><Zap fill="currentColor" aria-hidden/>Reaktion</button>}
      {finished&&!path&&<button className={trial||guestDemo?'aero-button':'aero-cta demo-slow'} onClick={()=>{setStadium(true);seek(finishClip,true)}}>
        <Clapperboard/> {trial||guestDemo?'Zeitlupe':'Zielsprint in Zeitlupe'}
      </button>}
      {/* A press begun on Pause must not activate Replay on release after the finish. */}
      {!entry&&!(trial&&finished)&&(finished?<button key="replay" className={path?'aero-cta':'aero-button'} onClick={()=>seek(0,false)}><RotateCcw/>{guestDemo?'Replay':'Nochmal ansehen'}</button>
        :<button key="pause" className="aero-button" onClick={()=>{trial?.stopGo();pause(!paused)}}>{paused?<><Play/>Fortsetzen</>:<><Pause/>Pause</>}</button>)}
      {!guestFinish&&soloButton}
      {!soloButton&&(trial&&!finished&&!photo?<button className="aero-button" onClick={()=>{trial.stopGo();seek(end,false)}}>
        Zum Ergebnis
      </button>:<button className="aero-button" onClick={trial&&!challenge?trial.choose:exit}>{trial?.rival?(state?.fromChat?'Zum Chat':state?.fromMap?'Zur Karte':state?.fromSetup?'Zur Rennwahl':trial.rival.ranking?'Zur Rangliste':'Zum Profil'):trial?.rematch?'Zum Verlauf':trial?'Ghost wählen':state?.fromGuestHome?'Zurück zu Home':state?.fromMap?'Zur Karte':'Zurück zur Auswahl'}</button>)}
    </footer>
  </section>
}

export default function RacePreview({userId}:{userId?:string}){
  const {search,state}=useLocation()
  const go=useNavigate()
  const distance=requestedSprint(search)
  const exit=()=>state?.fromGuestHome ? go('/home?distance='+distance,{replace:true})
    : state?.fromPicker ? go(-1) : go('/races?distance='+distance,{replace:true})
  const props={distance,userId,exit}
  const Start=cityMode&&(state?.cityRival||state?.rematch)?CityStart:GhostStart
  if(new URLSearchParams(search).get('duel')==='1')return <main>
    <Start key={distance} {...props} guestReturn={state?.fromGuestHome===true} muted={state?.demoMuted===true}>{trial=><Playback {...props} trial={trial}/>}</Start>
  </main>
  return <main><Playback key={distance} {...props}/></main>
}

// Keep the private route in the current screen, out of the URL and history.
export function CoursePreview(props:PreviewProps){
  const dialog=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  return <>
    <button className="sr-demo-link" onClick={()=>{dialog.current?.showModal();setOpen(true)}}><Play size={16}/> Rennvorschau ohne GPS</button>
    <dialog ref={dialog} className="demo-dialog" aria-label="Streckenvorschau" onClose={()=>setOpen(false)}>
      {open&&<Playback {...props} exit={()=>dialog.current?.close()}/>}
    </dialog>
  </>
}
