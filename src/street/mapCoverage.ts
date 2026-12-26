import { MercatorCoordinate, type Map as GLMap, type MapSourceDataEvent } from 'maplibre-gl'
import type { MapPoint } from '../lib/mapHostPlacement'

// An idle map can still be empty (e.g. HTTP 404). Conversely, a failed
// sprite request can leave every road usable. Count only real, rendered
// base geometry, never the radar, events, GPS or background.
export function observeCoverage(map: GLMap, show: (available:boolean)=>void) {
  let layers: string[] = []
  let dirty = false
  let lost = false
  let timer: number | undefined
  let last: boolean | undefined
  const report = (mapped:boolean) => {
    if (mapped !== last) show(mapped)
    last = mapped
  }
  function covers(point:MapPoint) {
    if (lost || !layers.length || map.isMoving() || map.getZoom()<=11.2) return false
    const {x,y} = map.project([point.lng,point.lat])
    const canvas = map.getCanvas()
    if (x<0 || y<0 || x>canvas.clientWidth || y>canvas.clientHeight) return false
    try {
      // Features close to the cursor may be from an adjacent tile. Use
      // the canonical tile of the hit, including for overzoomed sources.
      // MapLibre 6 exposes these three fields on GeoJSONFeature. Recheck
      // the missing-tile boundary fixture when upgrading the renderer.
      const world=MercatorCoordinate.fromLngLat([point.lng,point.lat])
      return map.queryRenderedFeatures([[x-40,y-40],[x+40,y+40]],{layers}).some(hit=>{
        const count=2**hit._z
        return Math.floor((world.x%1+1)%1*count)===hit._x && Math.floor(world.y*count)===hit._y
      })
    } catch { return false }
  }
  const check = () => {
    if (!dirty || lost || map.isMoving()) return
    dirty = false
    window.clearTimeout(timer)
    // The global overview is used for discovery, never for hosting.
    report(map.getZoom()<=11.2 || covers(map.getCenter()))
  }
  const schedule = () => {
    if (lost || !layers.length) return
    dirty = true
    window.clearTimeout(timer)
    timer = window.setTimeout(check,8000)
  }
  const data = (e:MapSourceDataEvent) => {
    if (e.sourceId==='openmaptiles' && !dirty) schedule()
  }
  const reset = () => {
    window.clearTimeout(timer)
    dirty = false
    layers = []
    last = undefined
  }
  const setup = () => {
    reset()
    layers = (map.getStyle()?.layers ?? []).filter(l =>
      (l.type==='fill' || l.type==='line') && l.source==='openmaptiles'
      && !l.id.startsWith('runnit-')).map(l=>l.id)
    if (!layers.length) report(false)
    else schedule()
  }
  const loading = () => {
    reset()
    timer=window.setTimeout(()=>report(false),12000)
  }
  loading()
  const loss = () => {
    lost = true
    reset()
    report(false)
  }
  const restore = () => {
    lost = false
    if (map.isStyleLoaded()) setup()
  }
  map.on('sourcedata',data)
  map.on('moveend',schedule)
  map.on('idle',check)
  map.on('webglcontextlost',loss)
  map.on('webglcontextrestored',restore)
  return {
    covers, setup, loading, isLost:()=>lost,
    dispose(){
      reset()
      map.off('sourcedata',data)
      map.off('moveend',schedule)
      map.off('idle',check)
      map.off('webglcontextlost',loss)
      map.off('webglcontextrestored',restore)
    }
  }
}
