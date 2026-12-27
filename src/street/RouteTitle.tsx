import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

export default function RouteTitle({name,visibility,kicker}:{name:string,visibility?:string,kicker?:string}){
  const line=useRef<HTMLSpanElement>(null)
  const [cut,mark]=useState(false)
  const [expanded,toggle]=useState(false)
  useLayoutEffect(()=>{
    const title=line.current
    if(!title||expanded)return
    const fit=()=>mark(title.scrollWidth>title.clientWidth)
    fit()
    if(typeof ResizeObserver==='undefined')return
    const observer=new ResizeObserver(fit)
    observer.observe(title)
    return ()=>observer.disconnect()
  },[expanded,name])
  return <div className={visibility?'rt-venue rt-caption':'rt-caption'} data-open={expanded||undefined}>
    {kicker&&<small>{kicker}</small>}
    <h1><span ref={line}>{name}</span></h1>
    {visibility&&<p>{visibility} · Street Routes</p>}
    {cut&&<button type="button" aria-expanded={expanded}
      aria-label={expanded?'Streckennamen einklappen':'Streckennamen anzeigen'}
      onClick={()=>toggle(!expanded)}><ChevronDown size={17} aria-hidden/></button>}
  </div>
}
