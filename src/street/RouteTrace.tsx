import { useId, useMemo } from 'react'
import { cumulative, type Point } from './geometry'
import { isClosedCourse } from './courseShape'

// Use only the planned, versioned course and relative distance. Never render
// raw user locations or request map tiles to play a recording.
export default function RouteTrace({path,progress,ghost,preview=false}:{path:Point[],progress:number,ghost?:number,preview?:boolean}){
  const flag=useId()
  const graph=useMemo(()=>{
    const distances=cumulative(path)
    const xs=path.map(p=>p[0]),ys=path.map(p=>p[1])
    const x=Math.min(...xs),y=Math.max(...ys),cos=Math.cos(y*Math.PI/180)
    const dx=(Math.max(...xs)-x)*cos,dy=y-Math.min(...ys)
    const k=preview?Math.min(156/dx,102/dy):Math.min(274/dx,90/dy)
    const curve=path.map(([lon,lat])=>[(preview?100:150)+((lon-x)*cos-dx/2)*k,(preview?73:58)+((y-lat)-dy/2)*k])
    return {curve,distances,line:curve.map(p=>p.join(',')).join(' ')}
  },[path,preview])
  const {curve,distances,line}=graph
  if(preview){
    const first=curve[0],last=curve[curve.length-1]
    const delta=Math.hypot(first[0]-last[0],first[1]-last[1])
    const loop=isClosedCourse(path)
    const near=delta<48
    const name=loop?'Gemeinsamer Start und Ziel':'Von Start A bis Ziel B'
    // Keep both pins on the course. Shift only the letter badges, even
    // when an open course almost closes at this scale.
    const marks=[first,last].map(([x,y],i)=>{
      if(!near)return {x,y,cx:x,cy:y}
      const left=i===(first[0]<=last[0]?0:1)
      const cx=Math.max(47,Math.min(153,(first[0]+last[0])/2))+(left?-23:23)
      const cy=(first[1]+last[1])/2>73?Math.min(first[1],last[1])-33:Math.max(first[1],last[1])+33
      return {x,y,cx,cy}
    })
    return <svg viewBox="0 0 200 146" role="img" aria-label={'Streckenverlauf · '+name} className="rt-briefing">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <polyline stroke="#002644" strokeWidth="10" points={line}/>
        <polyline stroke="#baff0a" strokeWidth="6" points={line}/>
        <polyline stroke="#f1ff9f" strokeWidth="2" points={line}/>
        <polyline className="rt-pass" pathLength="100" stroke="white" strokeWidth="5" points={line}/>
      </g>
      {!loop&&near&&marks.map(({x,y,cx,cy},i)=><g key={i} stroke={i?'white':'#bcff12'}>
        <line x1={x} y1={y} x2={cx} y2={cy} strokeWidth="2"/>
        <circle cx={x} cy={y} r="5" strokeWidth="2" fill="#021f3f"/>
      </g>)}
      {!loop&&marks.map(({cx,cy},i)=><g key={i} className="rt-pin" transform={'translate('+cx+' '+cy+')'}>
        <circle r="19" fill={i?'#62c9ff':'#bcff12'} opacity=".24"/>
        <circle r="14" fill="#021f3f" stroke={i?'white':'#c3ff15'} strokeWidth="2.5"/>
        <text y="6" textAnchor="middle" fill={i?'white':'#c3ff15'} fontSize="18" fontWeight="920">{i?'B':'A'}</text>
      </g>)}
      {loop&&<g transform={'translate('+first.join(' ')+')'}>
        <rect x="-21" y="-13" width="42" height="26" rx="13" fill="#011d3b" stroke="#bcff12" strokeWidth="2"/>
        <text y="5" textAnchor="middle" fill="white" fontSize="15" fontWeight="900">A/B</text>
      </g>}
    </svg>
  }
  function position(m:number){
    const i=distances.findIndex(d=>d>=m)
    const end=i<0?curve.length-1:i
    const b=curve[end],a=curve[Math.max(0,end-1)]
    const t=end?Math.min(1,(m-distances[end-1])/(distances[end]-distances[end-1]||1)):0
    return {x:a[0]+(b[0]-a[0])*t,y:a[1]+(b[1]-a[1])*t,end}
  }
  const {x,y,end}=position(progress)
  const rival=ghost===undefined?null:position(ghost)
  return <svg viewBox="0 0 300 116" width="100%" aria-label="Rekonstruktion auf dem gezeichneten Streckenverlauf" role="img">
    <defs>
      <pattern id={flag} patternUnits="userSpaceOnUse" width="6" height="6">
        <path fill="#fff" d="M0 0h6v6H0z"/>
        <path fill="#021731" d="M0 0h3v3H0zM3 3h3v3H3z"/>
      </pattern>
    </defs>
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <polyline stroke="#002348" strokeWidth="9" points={line}/>
      <polyline stroke="#6be6ff" strokeWidth="4" points={line}/>
      <polyline stroke="#d1ff0b" strokeWidth="4" points={[...curve.slice(0,end),[x,y]].map(p=>p.join(',')).join(' ')}/>
    </g>
    <circle cx={curve[0][0]} cy={curve[0][1]} r="4" fill="white"/>
    <g transform={'translate('+curve[curve.length-1].join(' ')+')'}>
      <path d="M0 0V-11" stroke="white" strokeWidth="2"/>
      <rect x={0} y={-11} width="12" height="9" rx="1" fill={'url(#'+flag+')'} stroke="#fff"/>
    </g>
    {rival&&<g className="rt-ghost-point" transform={'translate('+rival.x+' '+rival.y+')'}>
      <circle r="13" fill="#00baff" opacity=".36"/>
      <path d="M0 -11 11 0 0 11 -11 0Z" fill="#0072cf" stroke="#adfaff" strokeWidth="2"/>
      <path d="M0 -6 6 0 0 6 -6 0Z" fill="white"/>
    </g>}
    <circle cx={x} cy={y} r="12" fill="#d1ff0b" opacity=".25"/>
    <circle cx={x} cy={y} r="6" fill="#d1ff0b" stroke="white" strokeWidth="2"/>
  </svg>
}
