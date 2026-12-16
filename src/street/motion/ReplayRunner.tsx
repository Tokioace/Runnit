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
  const contextLost=useRef(false)
  const position=useRef(m)
  useLayoutEffect(()=>{
    position.current=m
    if(scene.current)paint(scene.current,ground.current!,m,distance)
  },[m,distance])
  useEffect(()=>{
    const node=canvas.current!
    const media=window.matchMedia('(prefers-reduced-motion: reduce)')
    let generation=0
    let request:AbortController|undefined
    function retire(){
      generation++
      request?.abort()
      request=undefined
      delete node.dataset.live
      scene.current?.close()
      scene.current=null
    }
    function lost(event:Event){
      event.preventDefault()
      contextLost.current=true
      retire()
    }
    function restored(){
      if(!contextLost.current)return
      contextLost.current=false
      void prepare()
    }
    async function prepare(){
      retire()
      if(contextLost.current||media.matches||document.hidden)return
      const token=generation
      try{
        // Only a visible, enlarged replay needs the optional face art.
        // Decode it while the track loads, falling back to the painted face.
        const active=new AbortController()
        request=active
        const [{openReplayTrack},ready,studio,heads]=await Promise.all([
          import('./introTrack'),
          import('./studio/garments').then(({preparePortrait})=>preparePortrait(look.model)).catch(()=>false),
          import('./studio/replayHead').catch(()=>null),
          import('./studio/athleteModel').then(({prepareHeads})=>prepareHeads(active,look.model)).catch(()=>null),
        ])
        if(token!==generation)return
        node.width=node.height=448
        let head
        if(ready&&studio){
          try{head=studio.replayHead(look,heads?.[look.model])}catch{/* Keep the lightweight head. */}
        }
        const current=openReplayTrack(node,look,head)
        if(!current)return
        scene.current=current
        paint(current,ground.current!,position.current,distance)
        node.dataset.live='true'
      }catch{if(token===generation)retire()}
    }
    media.addEventListener('change',prepare)
    document.addEventListener('visibilitychange',prepare)
    node.addEventListener('webglcontextlost',lost)
    node.addEventListener('webglcontextrestored',restored)
    void prepare()
    return ()=>{
      media.removeEventListener('change',prepare)
      document.removeEventListener('visibilitychange',prepare)
      node.removeEventListener('webglcontextlost',lost)
      node.removeEventListener('webglcontextrestored',restored)
      retire()
    }
  },[look,distance])
  return <>
    <div className="st-replay-ground" ref={ground} aria-hidden><i/><i/><i/></div>
    <canvas className="st-replay-runner" ref={canvas} aria-hidden/>
  </>
}
