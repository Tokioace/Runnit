import { useEffect, useLayoutEffect, useRef } from 'react'
import type { openReplayTrack } from './introTrack'
import type { Look } from './settings'

// The vector rig is always ready underneath. Only an explicitly enlarged
// sprint gets a context. No independent animation clock or GPU readback.
export default function ReplayRunner({look,m,distance}:{look:Look,m:number,distance:number}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const scene=useRef<ReturnType<typeof openReplayTrack>>(null)
  const position=useRef(m)
  useLayoutEffect(()=>{
    position.current=m
    scene.current?.paint(m,distance)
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
        current.paint(position.current,distance)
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
  return <canvas className="st-replay-runner" ref={canvas} aria-hidden/>
}
