import { useId, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Map as GLMap } from 'maplibre-gl'
import { mapNight } from '../lib/mapSolar'
import { isClosedCourse } from './courseShape'
import { routeIssue } from './footRoute'
import type { Point } from './geometry'
import './routeLights.css'

type Pixel = {x:number,y:number}
type Lights = {path:string,flow:boolean,start?:Pixel,finish?:Pixel,night:number}
type Props = {map:GLMap,points:Point[],approach:boolean}

// Clip each leg separately. Joining two visits to the screen across an
// off-screen bend would draw a shortcut that isn't part of the course.
export function routeLightPath(line:Pixel[],width:number,height:number,loop:boolean,
  painted:(p:Pixel)=>boolean) {
  if(width<60 || height<60 || line.length<2 || !line.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))return
  const first=line[0],last=line[line.length-1]
  const gatesApart=Math.hypot(last.x-first.x,last.y-first.y)>=62
  const gate=(p:Pixel)=>p.x>=28 && p.x<=width-28 && p.y>=31 && p.y<=height-7 && painted(p) ? p : undefined
  const path:string[]=[]
  const cells=new Map<number,number>()
  let visible=0,ambiguous=false,linked=false,checks=0
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],dx=b.x-a.x,dy=b.y-a.y
    let lo=0,hi=1
    for(const [p,d,size] of [[a.x,dx,width],[a.y,dy,height]]){
      if(!d){if(p<0||p>size)hi=-1;continue}
      const t=-p/d,u=(size-p)/d
      lo=Math.max(lo,Math.min(t,u))
      hi=Math.min(hi,Math.max(t,u))
    }
    if(lo>=hi){linked=false;continue}
    const x=a.x+lo*dx,y=a.y+lo*dy
    const length=(hi-lo)*Math.hypot(dx,dy)
    if(!Number.isFinite(length)||visible+length>6*(width+height))return
    // At high pitch MapLibre substitutes an off-screen point for a point
    // behind the camera. Verify the entry and exit legs against the layer.
    // Keep the native line alone on a heavily fragmented close-up.
    if((!linked||hi<1) && (++checks>12 || !painted({x:x+(hi-lo)*dx/2,y:y+(hi-lo)*dy/2})))return
    if(!linked)path.push('M'+x.toFixed(2)+' '+y.toFixed(2))
    path.push('L'+(a.x+hi*dx).toFixed(2)+' '+(a.y+hi*dy).toFixed(2))
    linked=hi===1
    // A crossing or retraced section gets steady edge light only. Work
    // in screen space, so even nearby parallel legs can separate on zoom.
    const count=Math.ceil(length/4)
    for(let n=0;n<count && !ambiguous;n++){
      const px=x+(hi-lo)*dx*n/count,py=y+(hi-lo)*dy*n/count
      if(loop && Math.hypot(px-first.x,py-first.y)<13)continue
      const key=Math.floor(py/8)*(Math.ceil(width/8)+1)+Math.floor(px/8)
      const at=visible+length*n/count
      if(at-(cells.get(key)??at)>16)ambiguous=true
      cells.set(key,at)
    }
    visible+=length
  }
  if(visible<32)return
  return {path:path.join(''),flow:visible>=72&&!ambiguous,
    start:loop||gatesApart?gate(first):undefined,finish:!loop&&gatesApart?gate(last):undefined}
}

// The open centre frames the existing letter pin. The glass feet and
// luminous threshold touch the exact course endpoint, not the top of a pin.
function Gate({point,finish=false,subtle=false}:{point:Pixel,finish?:boolean,subtle?:boolean}){
  const id=useId()
  const light=finish?'#69fbff':'#caff17'
  return <g className={finish?'rt-gate-finish':'rt-gate-start'}
    transform={`translate(${point.x} ${point.y}) scale(${subtle ? .74 : 1.16})`} opacity={subtle ? .65 : 1}>
    <defs>
      <linearGradient id={id} x2="0" y2="1">
        <stop stopColor="#f4ffff"/><stop offset=".14" stopColor="#70f8ff"/>
        <stop offset=".28" stopColor="#1882bd"/><stop offset=".66" stopColor="#003269"/>
        <stop offset="1" stopColor="#2fc5e1"/>
      </linearGradient>
    </defs>
    <path d="M-23 0V-22L-15-30H15L23-22V0Z" fill={light} opacity=".2"/>
    <path d="M-23-4V-22L-15-30H15L23-22V-4" stroke={light} strokeWidth="9" opacity=".19" fill="none"/>
    <ellipse rx="27" ry="5.5" fill="#002d56" fillOpacity=".42"/>
    <ellipse rx="22.5" ry="4.3" stroke={light} strokeWidth="1.25" fill={light} fillOpacity=".22"/>
    <path d="M-25 1V-19L-17-28H17L25-19V1H19V-17L15-22H-15L-19-17V1Z"
      stroke="#012c53" strokeWidth="2" fill={`url(#${id})`} strokeLinejoin="round"/>
    <path d="M-24-4V-19L-17-27H17L24-19V-4" stroke="white" fill="none" strokeOpacity=".93"/>
    <path d="M-20 1V-17L-15-23H15L20-17V1" stroke={light} strokeWidth="1.8" fill="none"/>
    <path d="M-26-3H-18V1H-26ZM18-3H26V1H18Z" fill="#003362" stroke="#adfaff"/>
    <path d="M-24-14H-21M21-14H24M-24-10H-21M21-10H24" stroke={light} strokeWidth="2"/>
    <path d="M-17 0H17" stroke="white" strokeWidth="2" strokeDasharray={finish?'3 3':undefined}/>
  </g>
}

export default function RouteLights({map,points,approach}:Props){
  const [layer,setLayer]=useState<HTMLElement>()
  const [lights,setLights]=useState<Lights>()
  useLayoutEffect(()=>{
    setLights(undefined)
    if(routeIssue(points))return
    const host=document.createElement('div')
    host.className='rt-route-lights'
    host.setAttribute('aria-hidden','true')
    map.getCanvas().after(host)
    setLayer(host)
    let frame:number
    const clear=()=>{cancelAnimationFrame(frame);setLights(undefined)}
    function draw(){
      if(map.isMoving()||!map.getLayer('run')||!map.isSourceLoaded('path'))return clear()
      const {clientWidth:w,clientHeight:h}=map.getCanvas()
      const lng=map.getCenter().lng
      const copies=map.getRenderWorldCopies()
      const line=points.map(([x,y])=>map.project([copies?x+360*Math.round((lng-x)/360):x,y]))
      const layout=routeLightPath(line,w,h,isClosedCourse(points),p=>
        !!map.queryRenderedFeatures([p.x,p.y],{layers:['run']}).length)
      setLights(layout?{...layout,night:mapNight(map)}:undefined)
    }
    // The animation uses the captured SVG path. No frame loop, second
    // renderer or new source. Re-project only after the camera settles.
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
    schedule()
    map.on('movestart',clear);map.on('moveend',schedule);map.on('idle',schedule)
    return ()=>{
      cancelAnimationFrame(frame)
      map.off('movestart',clear);map.off('moveend',schedule);map.off('idle',schedule)
      host.remove()
    }
  },[map,points])
  if(!layer || !lights)return null
  const {path,flow,start,finish,night}=lights
  return createPortal(<svg aria-hidden="true" focusable="false">
    <g fill="none" strokeLinejoin="round" strokeLinecap="round" opacity={approach ? .72 : 1}>
      <path d={path} stroke="#baff0d" strokeWidth="16" opacity={.09+night*.14}/>
      <path d={path} stroke="#96fffd" strokeWidth="11" opacity={.48+night*.26}/>
      <path d={path} stroke="#002d4d" strokeWidth="9"/>
      <path d={path} stroke="#85d900" strokeWidth="6"/>
      <path d={path} stroke="#deff61" strokeWidth="3.5"/>
      {flow&&<g className="rt-course-flow">
        <path d={path} stroke="#caff17" strokeWidth="7" strokeDasharray="22 62"/>
        <path d={path} stroke="#fcffdf" strokeWidth="3" strokeDasharray="9 75" strokeDashoffset="-13"/>
      </g>}
    </g>
    {start&&<Gate point={start} subtle={approach}/>}
    {finish&&!approach&&<Gate point={finish} finish/>}
  </svg>,layer)
}
