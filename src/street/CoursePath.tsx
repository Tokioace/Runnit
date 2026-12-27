import { memo } from 'react'
import type { courseSketch } from './courseSketch'

export default memo(function Path({sketch:{first,last,line}}:{sketch:ReturnType<typeof courseSketch>}){
  return <svg viewBox="0 0 90 55" className="rt-sketch" aria-hidden>
    <polyline stroke="var(--aero-lime)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" fill="none" points={line}/>
    <g transform={'translate('+first+')'}>
      <circle r="5" fill="#042346" stroke="#dcff48" strokeWidth="1.5"/>
      <circle r="2" fill="#fff"/>
    </g>
    <g transform={'translate('+last+')'}>
      {first!==last&&<circle r="3" fill="white" stroke="#011830" strokeWidth="1.5"/>}
      <path d="M0 -3V-12H9V-6H0" stroke="#012049" strokeWidth="2.6" fill="none" strokeLinejoin="round"/>
      <path d="M0 -3V-12" stroke="white" strokeWidth="1.2"/>
      <path d="M0 -12H9V-6H0Z" fill="white"/>
      <path d="M0 -12h3v3H0zm6 0h3v3H6zm-3 3h3v3H3z" fill="#011731"/>
    </g>
  </svg>
})
