import {compactFrame,compactSheet} from './compactStride'
import type {PairAssets} from './studio/athleteSource'
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { openReplayTrack } from './introTrack'
import type { ReplayStart } from './replayClock'
import type { Look } from './settings'
import { teamModel } from './studio/teamLook'

type Track=NonNullable<ReturnType<typeof openReplayTrack>>
type ReplayScene={close:Track['close'];paint:(m:number,distance:number,ready:number)=>ReturnType<Track['paint']>}

// Normalized ground coordinates, centered on the replay camera.
// Extra marks extend beyond the clipped lane even in landscape.
const stripes=Array.from({length:21},(_,i)=>{
  const n=i-10
  return 'M'+(n*.355)+' .355L'+(n*.445)+' .445'
}).join('')

function paint(scene:ReplayScene,ground:HTMLDivElement,m:number,distance:number,ready:number){
  scene.paint(m,distance,ready).forEach(({x,y,angle,width,height,opacity},index)=>{
    const shadow=ground.children[index] as HTMLElement
    shadow.style.transform=`translate(${x*100}%,${y*100}%) rotate(${angle}rad) scale(${width},${height})`
    shadow.style.opacity=String(opacity)
  })
}

// The vector rig remains mounted underneath. Only an explicitly enlarged
// sprint gets a context. No independent animation clock or GPU readback.
export default function ReplayRunner({model,canvas,poseVector,look,m,distance,ready,pair}:{
  model:ReplayStart,pair?:PairAssets,
  canvas:RefObject<HTMLCanvasElement>,poseVector:(meters:number)=>void,
  look:Look,m:number,distance:number,ready:number
}){
  const marks=useRef<SVGPathElement>(null)
  const ground=useRef<HTMLDivElement>(null)
  const redraw=useRef<()=>void>()
  const contextLost=useRef(false)
  const position=useRef({m,ready})
  useLayoutEffect(()=>{
    position.current={m,ready}
    redraw.current?.()
  },[m,ready])
  useLayoutEffect(()=>{
    const node=canvas.current!
    const team=teamModel(look)
    const media=window.matchMedia('(prefers-reduced-motion: reduce)')
    let generation=0,away=false
    let request:AbortController|undefined
    let scene:ReplayScene|undefined
    function retire(reveal=true){
      generation++
      request?.abort()
      request=undefined
      const wasLive=node.dataset.live
      delete node.dataset.live
      delete node.dataset.team
      redraw.current=undefined
      const previous=scene
      scene=undefined
      try{previous?.close()}catch{/* A lost context may already be gone. */}
      // A paused replay may have no further frames. Hand back the current
      // pose synchronously, before the browser can show a stale silhouette.
      if(reveal&&wasLive)poseVector(position.current.m)
    }
    function failed(){
      retire()
      if(team!==undefined)model.fail(node)
    }
    function lost(event:Event){
      event.preventDefault()
      contextLost.current=true
      failed()
    }
    function restored(){
      if(!contextLost.current)return
      contextLost.current=false
      void prepare()
    }
    function leave(){
      away=true
      retire()
    }
    function resume(){
      if(!away)return
      away=false
      void prepare()
    }
    async function prepare(){
      retire()
      if(away||contextLost.current||media.matches||document.hidden)return
      model.prepare(team!==undefined,node)
      const token=generation
      try{
        const active=new AbortController()
        request=active
        let current:ReplayScene|undefined
        if(team!==undefined){
          // A team kit already includes its own head. Fall back directly
          // to the vector runner if this optional model cannot load.
          const {openTeamReplay}=await import('./studio/teamReplay')
          if(token!==generation)return
          node.width=node.height=pair?288:448
          current=await openTeamReplay(node,look,team,active.signal,marks.current!,pair)
          if(token!==generation){current?.close();return}
        }else{
          const [{openReplayTrack},ready,studio,heads]=await Promise.all([
            import('./introTrack'),
            import('./studio/garments').then(({preparePortrait})=>preparePortrait(look.model)).catch(()=>false),
            import('./studio/replayHead').catch(()=>null),
            import('./studio/athleteModel').then(({prepareHeads})=>prepareHeads(active,look.model)).catch(()=>null),
          ])
          if(token!==generation)return
          node.width=node.height=pair?288:448
          let head
          if(ready&&studio){
            try{head=studio.replayHead(look,heads?.[look.model])}catch{/* Keep the lightweight head. */}
          }
          current=openReplayTrack(node,look,head)
        }
        if(!current)return failed()
        scene=current
        paint(current,ground.current!,position.current.m,distance,position.current.ready)
        redraw.current=()=>{
          try{paint(current,ground.current!,position.current.m,distance,position.current.ready)}
          catch{failed()}
        }
        if(team!==undefined)node.dataset.team=team?'Zoe':'Zak'
        node.dataset.live='true'
        model.prepare(false,node)
      }catch{if(token===generation)failed()}
    }
    window.addEventListener('pagehide',leave)
    window.addEventListener('pageshow',resume)
    media.addEventListener('change',prepare)
    document.addEventListener('visibilitychange',prepare)
    node.addEventListener('webglcontextlost',lost)
    node.addEventListener('webglcontextrestored',restored)
    void prepare()
    return ()=>{
      window.removeEventListener('pagehide',leave)
      window.removeEventListener('pageshow',resume)
      media.removeEventListener('change',prepare)
      document.removeEventListener('visibilitychange',prepare)
      node.removeEventListener('webglcontextlost',lost)
      node.removeEventListener('webglcontextrestored',restored)
      retire(false)
      model.prepare(false,node)
    }
  },[look,distance,canvas,poseVector,model,pair])
  return <>
    <svg className="st-replay-marks" viewBox="-0.5 -0.5 1 1" aria-hidden focusable="false">
      <path ref={marks} d={stripes} fill="none" stroke="#adf0ff" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
    </svg>
    <div className="st-replay-ground" ref={ground} aria-hidden><i/><i/><i/></div>
    <canvas className="st-replay-runner" ref={canvas} aria-hidden/>
  </>
}

// No second clock or WebGL context on a compact result. The vector
// fallback remains visible until this particular sheet has loaded.
export function CompactRunner({look,m}:{look:Look,m:number}){
  const src=useMemo(()=>compactSheet(look),[look])
  if(!src)return null
  const frame=compactFrame(m)
  return <span key={src} className="st-compact-runner" aria-hidden>
    <img alt="" src={src} draggable={false}
      style={{left:-(frame%12)*100+'%',top:-Math.floor(frame/12)*100+'%'}}
      onLoad={e=>{e.currentTarget.dataset.ready='true'}}
      onError={e=>{delete e.currentTarget.dataset.ready}}/>
  </span>
}
