import './profileMarker.css'
import {compactContact,compactFrame,compactSheet} from './compactStride'
import type {PairAssets} from './studio/athleteSource'
import { memo, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { openTeamReplay } from './studio/teamReplay'
import { releaseDetachedCanvas,type ReplayStart } from './replayClock'
import { profileBody,type Look } from './settings'

type Track=NonNullable<Awaited<ReturnType<typeof openTeamReplay>>>
type ReplayScene={close:Track['close'];paint:(m:number,distance:number,ready:number)=>ReturnType<Track['paint']>}

// A personal Ghost has the same kit as the runner. Give just that silhouette
// the stadium's ice palette while retaining its shading and alpha.
export const GhostIceFilter=memo(function GhostIceFilter({id}:{id:string}){
  return <svg width="0" height="0" style={{position:'absolute'}} aria-hidden focusable="false">
    <defs><filter id={id} colorInterpolationFilters="sRGB">
      <feColorMatrix type="matrix" values="
        .27 .90 .09 0 -.13
        .23 .77 .08 0  .25
        .14 .46 .05 0  .64
         0   0   0  1   0"/>
    </filter></defs>
  </svg>
})

// Normalized ground coordinates, centered on the replay camera.
// Extra marks extend beyond the clipped lane even in landscape.
const stripes=Array.from({length:21},(_,i)=>{
  const n=i-10
  return 'M'+(n*.355)+' .355L'+(n*.445)+' .445'
}).join('')

function paint(scene:ReplayScene,ground:HTMLDivElement|null,m:number,distance:number,ready:number){
  const shadows=scene.paint(m,distance,ready)
  if(!ground)return
  shadows.forEach(({x,y,angle,width,height,opacity},index)=>{
    const shadow=ground.children[index] as HTMLElement
    shadow.style.transform=`translate(${x*100}%,${y*100}%) rotate(${angle}rad) scale(${width},${height})`
    shadow.style.opacity=String(opacity)
  })
}

type Props={
  model:ReplayStart,pair?:PairAssets,compact:boolean,sheetOnly?:boolean,stillLane?:'ghost'|'self',
  canvas:RefObject<HTMLCanvasElement>,
  look:Look,m:number,distance:number,ready:number
}

// The four baked sheets use the identical rig, but only match four
// specific looks. Never cover a custom profile with the default kit.
export default function ReplayRunner(props:Props){
  const {look,compact,m}=props
  const src=useMemo(()=>compact?compactSheet(look):undefined,[compact,look])
  return <>
    {src?<CompactRunner key={src} src={src} m={m} stillLane={props.stillLane} sheetOnly={props.sheetOnly}/>:!props.sheetOnly&&<ProfileRunner {...props}/>}
    <span className="st-profile-marker" aria-hidden="true"/>
  </>
}

function ProfileRunner({model,canvas,look,m,distance,ready,pair,compact}:Props){
  const marks=useRef<SVGPathElement>(null)
  const ground=useRef<HTMLDivElement>(null)
  const redraw=useRef<()=>void>()
  const contextLost=useRef(false)
  // An offscreen lane can retire its scene before the canvas unmounts.
  const lastContext=useRef<WebGL2RenderingContext|null>(null)
  const position=useRef({m,ready})
  useLayoutEffect(()=>{
    position.current={m,ready}
    redraw.current?.()
  },[m,ready])
  useLayoutEffect(()=>{
    const node=canvas.current!
    const team=profileBody(look)
    // Reduced motion affects the playback clock and lead-in, never identity.
    const lazy=compact&&typeof IntersectionObserver!=='undefined'
    let visible=!lazy
    let revealTimer:number|undefined
    let generation=0,away=false
    let request:AbortController|undefined
    let scene:ReplayScene|undefined
    function retire(){
      generation++
      window.clearTimeout(revealTimer)
      request?.abort()
      request=undefined
      delete node.dataset.live
      delete node.dataset.team
      redraw.current=undefined
      if(lastContext.current)model.release(lastContext.current)
      const previous=scene
      scene=undefined
      try{previous?.close()}catch{/* A lost context may already be gone. */}
    }
    function failed(){
      retire()
      delete node.dataset.loading
      if(!compact)model.fail(node)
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
      if(away||contextLost.current||!visible||document.hidden)return
      if(!compact)model.prepare(true,node)
      // The position marker stays until the first successful draw.
      node.dataset.loading='true'
      revealTimer=window.setTimeout(()=>{delete node.dataset.loading},1200)
      const token=generation
      try{
        const active=new AbortController()
        request=active
        const {openTeamReplay}=await import('./studio/teamReplay')
        if(token!==generation)return
        node.width=node.height=compact?192:pair?288:448
        const current=await openTeamReplay(node,look,team,active.signal,marks.current,pair,!!ground.current)
        if(token!==generation){current?.close();return}
        if(!current)return failed()
        scene=current
        const gpu=lastContext.current=node.getContext('webgl2')
        const draw=()=>{
          paint(current,ground.current,position.current.m,distance,position.current.ready)
          if(gpu)model.submitted(gpu)
        }
        draw()
        redraw.current=()=>{
          try{draw()}
          catch{failed()}
        }
        node.dataset.team=team?'Zoe':'Zak'
        node.dataset.live='true'
        window.clearTimeout(revealTimer)
        delete node.dataset.loading
        if(!compact)model.prepare(false,node)
      }catch{if(token===generation)failed()}
    }
    window.addEventListener('pagehide',leave)
    window.addEventListener('pageshow',resume)
    // One observer per canvas. A fast scroll can queue both transitions
    // together, or deliver an old kit's last entry after canvas reuse.
    let disconnected=false
    const observer=lazy?new IntersectionObserver(entries=>{
      const entry=entries[entries.length-1]
      if(disconnected||!entry||visible===entry.isIntersecting)return
      visible=entry.isIntersecting
      if(visible)void prepare()
      else retire()
    },{rootMargin:'96px'}):undefined
    observer?.observe(node)
    document.addEventListener('visibilitychange',prepare)
    node.addEventListener('webglcontextlost',lost)
    node.addEventListener('webglcontextrestored',restored)
    void prepare()
    return ()=>{
      window.removeEventListener('pagehide',leave)
      window.removeEventListener('pageshow',resume)
      disconnected=true
      observer?.disconnect()
      away=true
      document.removeEventListener('visibilitychange',prepare)
      node.removeEventListener('webglcontextlost',lost)
      node.removeEventListener('webglcontextrestored',restored)
      // A live scene releases its own canvas. An offscreen lane may have
      // disposed its scene earlier, while this canvas was still connected.
      if(!scene&&lastContext.current)releaseDetachedCanvas(node,lastContext.current)
      retire()
      if(!compact)model.prepare(false,node)
    }
  },[look,distance,canvas,model,pair,compact])
  return <>
    {!compact&&!pair&&<svg className="st-replay-marks" viewBox="-0.5 -0.5 1 1" aria-hidden focusable="false">
      <path ref={marks} d={stripes} fill="none" stroke="#adf0ff" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
    </svg>}
    {(!compact||pair)&&<div className="st-replay-ground" data-mini={compact||undefined} ref={ground} aria-hidden><i/><i/><i/></div>}
    <canvas className="st-replay-runner" data-mini={compact||undefined} data-loading="true" ref={canvas} aria-hidden/>
  </>
}

// No second clock or WebGL context for an exact sheet.
export function CompactRunner({src,m,stillLane,sheetOnly}:{src:string}&Pick<Props,'m'|'stillLane'|'sheetOnly'>){
  // Two 384 px poses share one small asset. The matching 96-frame sheet
  // remains the fallback if the high-resolution version is unavailable.
  const [failed,fail]=useState(false)
  const still=stillLane&&!failed
  const file=still?src.replace(/\.webp$/,'-still.webp'):src
  const image=useRef<HTMLImageElement>(null)
  useLayoutEffect(()=>{
    const node=image.current!
    const timer=window.setTimeout(()=>{delete node.dataset.loading},1200)
    return ()=>window.clearTimeout(timer)
  },[file])
  const frame=still?(stillLane==='ghost'?0:1):compactFrame(m)
  const sole=(stillLane||sheetOnly)?compactContact(frame,still?stillLane:undefined):undefined
  return <>
    {sole&&<span className="st-compact-contact" aria-hidden>
      <i style={{left:sole[0]*100/128+'%',top:sole[1]*100/128+'%'}}/>
    </span>}
    <span key={file} className="st-compact-runner" aria-hidden>
      <img alt="" ref={image} src={file} draggable={false} data-loading="true"
        style={{left:-(frame%12)*100+'%',top:-Math.floor(frame/12)*100+'%',
          width:still?'200%':undefined,height:still?'100%':undefined}}
        onLoad={e=>{e.currentTarget.dataset.ready='true';delete e.currentTarget.dataset.loading}}
        onError={e=>{
          delete e.currentTarget.dataset.loading
          delete e.currentTarget.dataset.ready
          if(still)fail(true)
        }}/>
    </span>
  </>
}
