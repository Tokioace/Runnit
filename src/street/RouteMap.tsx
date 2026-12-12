import { useEffect, useRef, useState } from 'react'
import { Map as GLMap, Marker, NavigationControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { Crosshair, LocateFixed } from 'lucide-react'
import type { Point } from './geometry'

setWorkerUrl(workerUrl)
type Props={points:Point[],change?:(p:Point[])=>void}
export default function RouteMap(props:Props){
  const host=useRef<HTMLDivElement>(null)
  const map=useRef<GLMap>()
  const latest=useRef(props)
  const [ready,setReady]=useState(false)
  const [notice,warn]=useState('')
  const [manual,setManual]=useState('')
  const [busy,wait]=useState(false)
  latest.current=props
  useEffect(()=>{
    const {points}=latest.current
    let m:GLMap
    try{
      m=new GLMap({
        container:host.current!, center:points[0]||[10.45,51.15],zoom:points.length?15:5,
        interactive:true,dragRotate:false,pitchWithRotate:false,doubleClickZoom:false,
        style:{version:8,sources:{
          osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'},
          path:{type:'geojson',data:{type:'FeatureCollection',features:[]}}
        },layers:[
          {id:'base',type:'raster',source:'osm',paint:{'raster-saturation':-.33,'raster-brightness-max':.8}},
          {id:'shadow',type:'line',source:'path',paint:{'line-color':'#022958','line-width':9}},
          {id:'run',type:'line',source:'path',paint:{'line-color':'#caff17','line-width':5}}
        ]}
      })
    }catch{warn('Karte nicht verfügbar. Koordinaten können manuell eingegeben werden.');return}
    map.current=m
    m.addControl(new NavigationControl({showCompass:false}),'top-right')
    m.on('error',()=>warn('Kartendaten nicht verfügbar. Wege vor Ort prüfen.'))
    m.on('style.load',()=>setReady(true))
    if(points.length>=2){
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
      m.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],{duration:0,padding:40,maxZoom:18})
    }
    m.on('click',e=>{
      if(!latest.current.change)return
      if(m.getZoom()<14){warn('Bitte näher heranzoomen, um die Strecke genau zu zeichnen.');m.easeTo({center:e.lngLat,zoom:Math.min(15,m.getZoom()+4),duration:0});return}
      const {lng,lat}=e.lngLat.wrap()
      latest.current.change([...latest.current.points,[lng,lat]])
    })
    return ()=>{map.current=undefined;m.remove()}
  },[])
  useEffect(()=>{
    const m=map.current
    if(!m||!ready)return
    const points=props.points
    const source=m.getSource('path') as GeoJSONSource
    source?.setData({type:'FeatureCollection',features:points.length<2?[]:[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:points}}]})
    const markers=points.map((p,i)=>{
      const el=document.createElement('span')
      el.className='rt-pin'
      el.textContent=i===0?'A':i===points.length-1?'B':String(i)
      const marker=new Marker({element:el,draggable:Boolean(props.change)}).setLngLat(p).addTo(m)
      marker.on('dragend',()=>{
        const {lng,lat}=marker.getLngLat().wrap()
        latest.current.change?.(latest.current.points.map((pt,j)=>i===j?[lng,lat]:pt))
      })
      return marker
    })
    return ()=>markers.forEach(m=>m.remove())
  },[props.points,ready,!!props.change])
  function locate(){
    if(!navigator.geolocation){warn('Standort nicht verfügbar');return}
    const m=map.current
    wait(true)
    navigator.geolocation.getCurrentPosition(f=>{
      if(!m||map.current!==m)return
      m.jumpTo({center:[f.coords.longitude,f.coords.latitude],zoom:17})
      wait(false);warn('')
    },()=>{if(map.current===m){warn('Standort nicht verfügbar. Du kannst die Karte verschieben.');wait(false)}},{timeout:9000})
  }
  return <section>
    <div className="rt-map aero-glass"><div ref={host}/>{props.change&&<>
      <button className="aero-button" aria-label="Standort zentrieren" disabled={busy} onClick={locate}><LocateFixed size={18}/></button>
      <Crosshair size={20} className="rt-cross"/></>}</div>
    {notice&&<p role="status" className="st-note">{notice}</p>}
    {props.change&&<details className="rt-manual">
      <summary>Wegpunkt per Koordinaten</summary>
      <form className="st-box aero-glass" onSubmit={e=>{
        e.preventDefault()
        const [lat,lng,...extra]=manual.trim().split(/[,;\s]+/).map(Number)
        if(extra.length||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>85||Math.abs(lng)>180){warn('Breiten- und Längengrad prüfen.');return}
        props.change([...props.points,[lng,lat]])
        map.current?.jumpTo({center:[lng,lat],zoom:17});setManual('');warn('')
      }}>
        <label>Breitengrad, Längengrad<input required placeholder="Breite, Länge" value={manual} onChange={e=>setManual(e.target.value)}/></label>
        <button className="aero-button">Wegpunkt hinzufügen</button>
      </form>
    </details>}
  </section>
}
