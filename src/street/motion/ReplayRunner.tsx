import { useEffect, useLayoutEffect, useRef } from 'react'
import type { openReplayTrack } from './introTrack'
import type { Look } from './settings'

type ReplayScene=NonNullable<ReturnType<typeof openReplayTrack>>

function paint(scene:ReplayScene,ground:HTMLDivElement,m:number,distance:number){
  scene.paint(m,distance).forEach(({x,y,angle,width,height,opacity},index)=>{
    const shadow=ground.children[index] as HTMLElement
    shadow.style.transform=`translate(${x*100}%,${y*100}%) rotate(${angle}rad) scale(${width},${height})`
    shadow.style.opacity=String(opacity)
  })
}

// The vector rig is always ready underneath. Only an explicitly enlarged
// sprint gets a context. No independent animation clock or GPU readback.
export default function ReplayRunner({look,m,distance}:{look:Look,m:number,distance:number}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const ground=useRef<HTMLDivElement>(null)
  const scene=useRef<ReplayScene|null>(null)
  const position=useRef(m)
  useLayoutEffect(()=>{
    position.current=m
    if(scene.current)paint(scene.current,ground.current!,m,distance)
  },[m,distance])
  useEffect(()=>{
    const node=canvas.current!
    const media=window.matchMedia('(prefers-reduced-motion: reduce)')
    let generation=0
    function retire(){
      generation++
      delete node.dataset.live
      scene.current?.close()
      scene.current=null
    }
    function lost(event:Event){
      event.preventDefault()
      retire()
    }
    async function prepare(){
      retire()
      if(media.matches||document.hidden)return
      const token=generation
      try{
        const {openReplayTrack}=await import('./introTrack')
        if(token!==generation)return
        node.width=node.height=448
        const current=openReplayTrack(node,look)
        if(!current)return
        scene.current=current
        paint(current,ground.current!,position.current,distance)
        node.dataset.live='true'
      }catch{retire()}
    }
    media.addEventListener('change',prepare)
    document.addEventListener('visibilitychange',prepare)
    node.addEventListener('webglcontextlost',lost)
    node.addEventListener('webglcontextrestored',prepare)
    void prepare()
    return ()=>{
      media.removeEventListener('change',prepare)
      document.removeEventListener('visibilitychange',prepare)
      node.removeEventListener('webglcontextlost',lost)
      node.removeEventListener('webglcontextrestored',prepare)
      retire()
    }
  },[look,distance])
  return <>
    <div className="st-replay-ground" ref={ground} aria-hidden><i/><i/><i/></div>
    <canvas className="st-replay-runner" ref={canvas} aria-hidden/>
  </>
}
