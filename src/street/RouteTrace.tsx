import { useMemo } from 'react'
import { cumulative, type Point } from './geometry'

// Use only the planned, versioned course and relative distance. Never render
// raw user locations or request map tiles to play a recording.
export default function RouteTrace({path,progress}:{path:Point[],progress:number}){
  const graph=useMemo(()=>{
    const distances=cumulative(path)
    const xs=path.map(p=>p[0]),ys=path.map(p=>p[1])
    const x=Math.min(...xs),y=Math.max(...ys),cos=Math.cos(y*Math.PI/180)
    const dx=(Math.max(...xs)-x)*cos,dy=y-Math.min(...ys)
    const k=Math.min(274/dx,90/dy)
    const curve=path.map(([lon,lat])=>[150+((lon-x)*cos-dx/2)*k,58+((y-lat)-dy/2)*k])
    return {curve,distances,line:curve.map(p=>p.join(',')).join(' ')}
  },[path])
  const {curve,distances,line}=graph
  const i=distances.findIndex(d=>d>=progress)
  const end=i<0?curve.length-1:i
  const b=curve[end],a=curve[Math.max(0,end-1)]
  const t=end?Math.min(1,(progress-distances[end-1])/(distances[end]-distances[end-1])):0
  const x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t
  return <svg viewBox="0 0 300 116" width="100%" aria-label="Rekonstruktion auf dem gezeichneten Streckenverlauf" role="img">
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <polyline stroke="#002348" strokeWidth="9" points={line}/>
      <polyline stroke="#6be6ff" strokeWidth="4" points={line}/>
      <polyline stroke="#d1ff0b" strokeWidth="4" points={[...curve.slice(0,end),[x,y]].map(p=>p.join(',')).join(' ')}/>
    </g>
    <circle cx={curve[0][0]} cy={curve[0][1]} r="4" fill="white"/>
    <rect x={curve[curve.length-1][0]-5} y={curve[curve.length-1][1]-5} width="10" height="10" fill="#002348" stroke="white" strokeWidth="2"/>
    <circle cx={x} cy={y} r="12" fill="#d1ff0b" opacity=".25"/>
    <circle cx={x} cy={y} r="6" fill="#d1ff0b" stroke="white" strokeWidth="2"/>
  </svg>
}
