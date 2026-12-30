import MapClimate from '../components/map/MapClimate'
import {isTerrainError} from '../lib/mapTerrain'
import RouteLights from './RouteLights'
import MapRunner from '../components/map/MapRunner'
import { locationPermission } from '../lib/locationPermission';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MercatorCoordinate, LngLatBounds, Map as GLMap, Marker, ScaleControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { LocateFixed, MapPinPlus, Maximize, Minus, Plus, RefreshCw } from 'lucide-react'
import { BEARING_DEGREES, PITCH_DEGREES, STYLE_URL, isStreetName, styleDaylight, syncBuildings } from '../lib/mapDaylight'
import { readPosition } from './position'
import { streetAuthPulse } from './sessionPulse'
import { OWN_GPS_MAX_FIX_AGE_MS } from '../lib/mapOwnGpsProximity'
import { MAX_ACCURACY_M } from '../lib/sprintGps'
import { parseRouteCoordinates, validPoint, type Point } from './geometry'
import { finishCaption, routePins } from './mapPins'
import { sketchPins } from './sketchPins'
import { routeDirections } from './routeDirections'
import 'maplibre-gl/dist/maplibre-gl.css'
import './routeMap.css'

setWorkerUrl(workerUrl)

type Props = {
  userId?:string
  points: Point[]
  // Training owns its admitted watch and projected markers. Never create
  // another location request or frame the entire course while finding A.
  approachOverlay?: (view:GLMap|undefined)=>React.ReactNode
  // Routed geometry can contain many vertices. Only stops are editable.
  stops?: Point[]
  alternatives?: Point[][]
  change?: (stops: Point[]) => void
  showLocation?: boolean
  requireMapConsent?: boolean
  sessionSignal?: AbortSignal
  runout?: Point
  onReady?: (mapped: boolean) => void
}
type Position = { point: Point, accuracy: number, sampledAt: number }
type Status = 'sketch' | 'loading' | 'mapped' | 'partial' | 'empty' | 'offline' | 'unsupported'
const berlin: Point = [13.3822, 52.5175]

function frame(map: GLMap, {points, stops = points, runout, alternatives}: Props) {
  const anchors = points.length ? [...points] : [...stops]
  if (runout) anchors.push(runout)
  for (const other of alternatives ?? []) anchors.push(...other)
  if (!anchors.length) return
  const bounds = new LngLatBounds()
  for (const point of anchors) bounds.extend(point)
  // fitBounds measures a flat rectangle. In the pitched view the far
  // edge recedes. The near edge expands sideways, so reserve enough
  // space for the full start marker when A sits on the near left corner.
  const tilted = map.getPitch() >= 40
  map.fitBounds(bounds, {duration:0, maxZoom:18, bearing:map.getBearing(),
    padding:runout ? {left:56,right:100,top:tilted?52:62,bottom:41} :
      {left:tilted?60:40, right:106, top:tilted?76:99, bottom:tilted?24:42}})
}

function Chevrons({marks}:{marks:ReturnType<typeof routeDirections>}) {
  return <g aria-hidden="true" fill="#004557" stroke="#f4ffe4" strokeWidth="1.25" strokeLinejoin="round">
    {marks.map(({x,y,angle},i)=><path key={i} className="rt-direction" transform={`translate(${x} ${y}) rotate(${angle})`}
      d="M-5 -6 L5 0 L-5 6 L-2 0 Z"/>)}
  </g>
}

// MapLibre symbol collisions cannot see our HTML handles or street names.
// Measure them after the map settles, never during a pan or every frame.
function MapDirections({map,points,stops,position}:{map:GLMap,points:Point[],stops:Point[],position?:Position}) {
  const [marks,setMarks]=useState<ReturnType<typeof routeDirections>>([])
  useLayoutEffect(()=>{
    let frame:number
    const clear=()=>{cancelAnimationFrame(frame);setMarks([])}
    function draw(){
      if(map.isMoving()||!map.getLayer('run'))return
      const {left,top,width,height}=map.getCanvas().getBoundingClientRect()
      const root=map.getContainer().parentElement!
      const labels=[...root.querySelectorAll('.rt-pin,.rt-locate,.rt-map-tools,.rt-position,.map-athlete,.runnit-street-names span,.rt-state,.maplibregl-ctrl-scale')]
      const orb=document.querySelector('.chat-orb')
      if(orb)labels.push(orb)
      const occupied=labels.map(el=>{
        const r=el.getBoundingClientRect()
        const gps=el.classList.contains('rt-position')
        const inset=gps?-8:el.classList.contains('map-athlete')?r.width*.25:0
        const extra=gps?32:6
        return {left:r.left-left+inset,top:r.top-top,right:r.right-left-inset,bottom:r.bottom-top+extra}
      })
      // Crowded walking stops still have a four-pixel dot when their
      // draggable handle has been culled at this zoom.
      if(stops!==points && stops.length>3)for(const stop of stops.slice(1,-1)){
        const {x,y}=map.project(stop)
        occupied.push({left:x-5,right:x+5,top:y-5,bottom:y+5})
      }
      const arrows=routeDirections(points.map(p=>map.project(p)),width,height,occupied)
      // Suppress arrows if the actual line hasn't painted yet, or falls
      // behind the horizon in a pitched, zoomed-in view.
      setMarks(arrows.filter(({x,y})=>map.queryRenderedFeatures([x,y],{layers:['run']}).length))
    }
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
    clear()
    schedule()
    document.addEventListener('runnit:map-overlay',schedule)
    map.on('movestart',clear);map.on('moveend',schedule);map.on('idle',schedule)
    return ()=>{
      document.removeEventListener('runnit:map-overlay',schedule)
      cancelAnimationFrame(frame)
      map.off('movestart',clear);map.off('moveend',schedule);map.off('idle',schedule)
    }
  },[map,points,stops,position])
  return marks.length?<svg className="rt-directions" aria-hidden="true"><Chevrons marks={marks}/></svg>:null
}

// Keep real route, waypoint and position geometry visible on browsers
// without WebGL2. No streets, distances or other features are inferred.
function LocalPlot({points, pins, position, runout, alternatives}: {
  alternatives?:Point[][]
  points:Point[], pins:ReturnType<typeof routePins>['pins'], position?:Position, runout?:Point,
}) {
  const all = [...points, ...pins.map(p => p.point)]
  for (const other of alternatives ?? []) all.push(...other)
  if (position) all.push(position.point)
  if (runout) all.push(runout)
  if (!all.length) return <p className="rt-no-gl">Standort oder Koordinaten wählen</p>
  const coords = all.map(p => MercatorCoordinate.fromLngLat(p))
  const xs = coords.map(p => p.x), ys = coords.map(p => p.y)
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
  const k = Math.min(244/(right-left), 120/(bottom-top), 1e9)
  function project(point:Point):Point {
    const {x,y} = MercatorCoordinate.fromLngLat(point)
    return [150 + k*(x-(left+right)/2), 90 + k*(y-(top+bottom)/2)]
  }
  const marks=sketchPins(pins,project)
  const occupied=marks.map(({cx,cy})=>({left:cx-14,right:cx+14,top:cy-14,bottom:cy+14}))
  if(position){
    const [x,y]=project(position.point)
    occupied.push({left:x-13,right:x+13,top:y-8,bottom:y+25})
  }
  const directions=runout?[]:routeDirections(points.map(p=>{const [x,y]=project(p);return {x,y}}),300,180,occupied)
  return <svg viewBox="0 0 300 180" role="img" aria-label="Streckenskizze ohne Straßen">
    {alternatives?.map((path,i)=><polyline key={i} stroke="#8beaff" strokeWidth="3" strokeDasharray="5 4"
      fill="none" points={path.map(p => project(p).join(',')).join(' ')}/>)}
    {points.length > 1 && <polyline stroke="#caff17" fill="none" strokeWidth="4"
      strokeLinejoin="round" points={points.map(p => project(p).join(',')).join(' ')}/>}
    <Chevrons marks={directions}/>
    {runout && <g>
      <polyline stroke="#ffce42" strokeWidth="4" strokeDasharray="4 3"
        points={[points[points.length-1],runout].map(p => project(p).join(',')).join(' ')}/>
      <circle transform={'translate('+project(runout)+')'} r="5" fill="#ffce42" stroke="#001a39" strokeWidth="2"/>
    </g>}
    {marks.map(({index,x,y,cx,cy}) => (cx!==x||cy!==y)&&<g key={index}>
      <line x1={x} y1={y} x2={cx} y2={cy} stroke="white" strokeWidth="2"/>
      <circle cx={x} cy={y} r="3.5" fill="#caff17" stroke="#012345" strokeWidth="1.5"/>
    </g>)}
    {marks.map(({cx,cy,index,label}) => <g key={index} data-pin={label} transform={'translate('+cx+','+cy+')'}>
      {pins.length>4 && /^\d+$/.test(label) ? <circle r="3" fill="#fff" stroke="#003965"/> : <>
        <circle r="13" fill="#caff17" stroke="white" strokeWidth="2"/>
        <text y="4" fill="#012345" textAnchor="middle" fontSize="12" fontWeight="bold">{label}</text>
      </>}
    </g>)}
    {position && <g transform={'translate('+project(position.point)+')'}>
      <circle r="7" fill="#0369ef" stroke="white" strokeWidth="2"/>
      <text y="23" textAnchor="middle" fill="white" fontSize="13" fontWeight="bold">DU</text>
    </g>}
  </svg>
}

function installCourse(map: GLMap, {runout, change}: Props) {
  const layout = { 'line-cap':'round', 'line-join':'round' } as const
  // Keep the stroke above the skyline but below Liberty's street names.
  // On the offline canvas undefined appends it to the empty style.
  const streetNames = map.getStyle().layers.find(isStreetName)?.id
  if (change) {
    map.addSource('other-walks', {type:'geojson', data:{type:'FeatureCollection', features:[]}})
    map.addLayer({id:'other-edge', source:'other-walks', type:'line', layout,
      paint:{'line-color':'#022943', 'line-width':6, 'line-opacity':0.84}},streetNames)
    map.addLayer({id:'other-line', source:'other-walks', type:'line', layout,
      paint:{'line-color':'#74edff', 'line-width':3, 'line-dasharray':[2,2]}},streetNames)
  }
  if (runout) {
    map.addSource('brake', {type:'geojson', data:{type:'FeatureCollection', features:[]}})
    map.addLayer({id:'brake-edge',source:'brake',type:'line',layout,
      paint:{'line-color':'#001a39','line-width':8}},streetNames)
    map.addLayer({id:'runout', source:'brake', type:'line',
      paint:{'line-color':'#ffce42','line-width':5,'line-dasharray':[1.1,.7]}},streetNames)
  }
  map.addSource('path', {type:'geojson', data:{type:'FeatureCollection', features:[]}})
  map.addLayer({id:'ambient', source:'path', type:'line', layout,
    paint:{'line-color':'#022943', 'line-blur':10, 'line-width':20, 'line-opacity':0.65}},streetNames)
  map.addLayer({id:'shadow', source:'path', type:'line', layout,
    paint:{'line-color':'#08384c', 'line-width':9}},streetNames)
  map.addLayer({id:'run', source:'path', type:'line', layout,
    paint:{'line-color':'#aff600', 'line-width':6}},streetNames)
  map.addLayer({id:'glint', source:'path', type:'line', layout,
    paint:{'line-color':'#ffffa0', 'line-width':2, 'line-opacity':0.82}},streetNames)
  if (change) {
    // All requested stops remain visible even if the labels overlap. No
    // connecting line is drawn until the walking service returns one.
    map.addSource('stops', {type:'geojson', data:{type:'FeatureCollection', features:[]}})
    map.addLayer({id:'waypoints',source:'stops',type:'circle',
      paint:{'circle-radius':4,'circle-color':'#ecffff','circle-stroke-width':1.5,'circle-stroke-color':'#003965'}})
  }
}

function updateLine(map: GLMap, id: string, coordinates: Point[]) {
  const source = map.getSource<GeoJSONSource>(id)
  source?.setData(coordinates.length < 2 ? {type:'FeatureCollection', features:[]} : {type:'LineString', coordinates})
}

export default function RouteMap(props: Props) {
  const {points, stops = points, alternatives, change, showLocation = true, runout, sessionSignal} = props
  // The shorter planning surface needs room to grab both ends of a route.
  // Preserve the sprint preview's calibrated framing of the braking zone.
  const guiding=!!props.approachOverlay
  const coursePitch = guiding ? PITCH_DEGREES : runout ? PITCH_DEGREES + 6 : 58
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<GLMap>()
  const latest = useRef(props)
  const [status, setStatus] = useState<Status>(props.requireMapConsent ? 'sketch' : 'loading')
  const [climateMap,setClimateMap] = useState<GLMap>()
  const sketch = status === 'sketch'
  const [revision, reset] = useState(0)
  const [styleRevision, refresh] = useState(0)
  const [notice, warn] = useState('')
  const [manual, setManual] = useState('')
  const coordinateHint = useId()
  const [invalidPair, setInvalidPair] = useState(false)
  const [tilted, tilt] = useState(true)
  const [busy, wait] = useState(false)
  const [position, locateAt] = useState<Position>()
  const [runnerAnchor,setRunnerAnchor] = useState<{node:HTMLSpanElement;map:GLMap;fix:Position}>()
  const [contextLost,setContextLost] = useState(false)
  const [overview, setOverview] = useState(!points.length && !stops.length)
  const request = useRef<AbortController>()
  const resumeAt = useRef(0)
  const positioned = useRef(false)
  const fitted = useRef(false)
  const savedCamera = useRef<{center:Point, zoom:number, pitch:number, bearing:number}>()
  function retry() {
    const m = map.current
    if (m) savedCamera.current = {
      center:m.getCenter().toArray(), zoom:m.getZoom(), pitch:m.getPitch(), bearing:m.getBearing(),
    }
    reset(n => n+1)
  }
  latest.current = props

  useLayoutEffect(() => {
    // A one-shot GPS callback can arrive after switching tabs. Retire it
    // before it can move the camera and request tiles around that fix.
    // The editor owns the confirmed stops; only the temporary pin expires.
    // Some browsers can return a recent device sample even with maximumAge
    // zero. Never accept a sample acquired before the last privacy boundary.
    const boundary = () => {resumeAt.current = Date.now()}
    const retire = () => {
      boundary()
      request.current?.abort()
      request.current = undefined
      wait(false)
      locateAt(undefined)
    }
    if (!showLocation) {retire();return}
    const visibility = () => document.visibilityState === 'visible' ? boundary() : retire()
    const account = (event:StorageEvent) => {if (event.key === streetAuthPulse) retire()}
    sessionSignal?.addEventListener('abort', retire)
    window.addEventListener('pagehide', retire)
    window.addEventListener('pageshow', boundary)
    window.addEventListener('storage', account)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      request.current?.abort()
      sessionSignal?.removeEventListener('abort', retire)
      window.removeEventListener('pagehide', retire)
      window.removeEventListener('pageshow', boundary)
      window.removeEventListener('storage', account)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [showLocation, sessionSignal])

  useEffect(() => {
    // No style or viewport tile request until the user opts in. GPS and
    // coordinate entry can still draw the local SVG without a GL context.
    if (sketch || sessionSignal?.aborted) return
    const node = host.current!
    const initial = latest.current
    const camera = savedCamera.current
    savedCamera.current = undefined
    let m: GLMap
    let shown:Status|undefined
    const update = (s: Status) => {
      if (shown===s) return
      shown=s
      // A camera gesture temporarily clears route readiness. Keep the
      // already authorised overlays on this same map until coverage fails.
      if(s==='mapped'||s==='partial')setClimateMap(m)
      else if(s!=='loading')setClimateMap(undefined)
      setStatus(s)
      latest.current.onReady?.(s === 'mapped')
    }
    update('loading')
    try {
      m = new GLMap({
        container:node, style:STYLE_URL, center:initial.points[0] ?? initial.stops?.[0] ?? position?.point ?? berlin,
        zoom:16.5, pitch:tilted ? coursePitch : 0, bearing:tilted && !guiding ? BEARING_DEGREES : 0,
        ...camera, doubleClickZoom:false, dragRotate:false, pitchWithRotate:false, touchPitch:false,
        attributionControl:false, maxZoom:20, canvasContextAttributes:{antialias:!!runout || window.devicePixelRatio<2},
      })
    } catch {
      node.replaceChildren()
      update('unsupported')
      return
    }
    map.current = m
    setContextLost(false)
    if(!runout)m.setVerticalFieldOfView(46)
    m.touchZoomRotate.disableRotation()
    m.addControl(new ScaleControl({maxWidth:70}), 'bottom-left')
    if (!camera && !guiding) {
      fitted.current = Boolean(initial.points.length)
      frame(m, initial)
    }
    // A compact tray, rotating the phone or changing Safari chrome can
    // resize the canvas. Refit only when the user has not taken the camera.
    m.on('resize', () => {
      if (fitted.current && map.current === m && node.clientHeight>0) frame(m, latest.current)
    })
    let offline = false
    let hasStreets = false
    let roadLayers:string[] = []
    let styleLoaded = false
    let checkedViewport = false
    let tileError = false
    let timer:number | undefined
    let contextTimer: number | undefined
    let lost = false
    const fallback = () => {
      if (map.current !== m || offline) return
      offline = true
      update('offline')
      // The WebGL camera, GPS and course stay usable without sending the
      // viewport to a second provider or pretending streets are available.
      m.setStyle({version:8, sources:{}, layers:[]}, {diff:false})
    }
    const checkRoads = () => roadLayers.length>0 && m.queryRenderedFeatures({layers:roadLayers}).length>0
    const armTimeout = () => {
      window.clearTimeout(timer)
      if (offline || lost) return
      timer = window.setTimeout(() => {
        if (map.current !== m || offline || lost) return
        if (!styleLoaded) return fallback()
        // A slow tile must not tear down the loaded style. Keep partially
        // visible roads while idle waits for the remaining responses.
        hasStreets = checkRoads()
        update(hasStreets?'partial':'empty')
      },12000)
    }
    armTimeout()
    m.on('error', event => {
      if(isTerrainError(event))return
      // A missing optional glyph or icon should never erase a usable street map.
      if (!m.getStyle()) return fallback()
      if (map.current !== m || offline || lost) return
      // An individual tile can fail while neighboring streets remain usable.
      // Keep them mounted and withhold the sprint check until a clean retry.
      if ('sourceId' in event && event.sourceId === 'openmaptiles') {
        tileError = true
        if (hasStreets) update('partial')
      }
    })
    m.on('style.load', () => {
      if (map.current !== m) return
      try {
        if (!offline) {
          styleDaylight(m, true)
          styleLoaded = true
          // Buildings, water and our route overlay do not prove the
          // presence of streets. Query only rendered transport lines.
          roadLayers = m.getStyle().layers.filter(layer =>
            layer.type==='line' && layer.source==='openmaptiles' &&
            (layer['source-layer']==='transportation'||layer['source-layer']==='road')
          ).map(layer=>layer.id)
        }
        installCourse(m, latest.current)
        refresh(n => n+1)
      } catch { fallback() }
    })
    m.on('movestart', event => {
      if (event.originalEvent) fitted.current = false
      if (hasStreets && !offline && !lost && map.current===m) {
        hasStreets = false
        // Rendering the partial-data warning itself resizes the map.
        // Do not immediately remove the warning again on that resize.
        if (shown==='mapped') update('loading')
      }
    })
    m.on('moveend', () => {
      checkedViewport = false
      armTimeout()
    })
    m.on('sourcedata', event => {
      if (event.sourceId === 'openmaptiles') checkedViewport = false
    })
    m.on('idle', () => {
      if (map.current !== m || offline || lost || !styleLoaded) return
      window.clearTimeout(timer)
      if (!checkedViewport) {
        checkedViewport = true
        hasStreets = checkRoads()
      }
      update(!hasStreets ? 'empty' : tileError ? 'partial' : 'mapped')
    })
    m.on('webglcontextlost', () => {
      if (map.current !== m) return
      lost = true
      setContextLost(true)
      window.clearTimeout(timer)
      window.clearTimeout(contextTimer)
      update('loading')
      contextTimer = window.setTimeout(() => {
        if (map.current === m && lost) update('unsupported')
      }, 6000)
    })
    m.on('webglcontextrestored', () => {
      if (map.current !== m) return
      lost = false
      setContextLost(false)
      window.clearTimeout(contextTimer)
      checkedViewport = false
      hasStreets = false
      update(offline ? 'offline' : 'loading')
      armTimeout()
      requestAnimationFrame(() => { if (map.current === m) m.resize() })
    })
    m.on('dragstart', () => setOverview(false))
    m.on('pitchend', () => {
      tilt(m.getPitch() > 0)
      syncBuildings(m)
    })
    m.on('click', event => {
      const current = latest.current
      if (!current.change || map.current !== m) return
      if ((offline || !hasStreets) && !(current.stops ?? current.points).length && !positioned.current) {
        warn('Ohne Straßenkarte bitte zuerst Standort oder Koordinaten wählen.')
        return
      }
      if (m.getZoom() < 14) {
        warn('Für genauere Punkte bitte näher heranzoomen.')
        m.jumpTo({center:event.lngLat, zoom:Math.min(15, m.getZoom()+4)})
        return
      }
      const {lng, lat} = event.lngLat.wrap()
      if (!validPoint([lng, lat])) return
      warn('')
      current.change([...(current.stops ?? current.points), [lng, lat]])
    })
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(contextTimer)
      map.current = undefined
      m.remove()
    }
    // Rebuild only on explicit retry. Edits and GPS fixes keep the user's camera.
  }, [revision, sketch, sessionSignal,guiding])

  useEffect(() => {
    const m = map.current
    if (!m || !styleRevision) return
    m.getSource<GeoJSONSource>('other-walks')?.setData(alternatives?.length
      ? {type:'MultiLineString',coordinates:alternatives}
      : {type:'FeatureCollection',features:[]})
    updateLine(m, 'path', points)
    m.getSource<GeoJSONSource>('stops')?.setData(stops.length>3 && stops!==points
      ? {type:'MultiPoint',coordinates:stops.slice(1,-1)}
      : {type:'FeatureCollection',features:[]})
    if (runout && points.length) updateLine(m, 'brake', [points[points.length-1],runout])
  }, [styleRevision, points, stops, runout, alternatives])

  // Planning or switching alternatives can move both endpoints and add a
  // detour. Fit the entire returned geometry once, never during a manual drag.
  const previousStops = useRef(stops)
  useEffect(() => {
    const changed = previousStops.current !== stops
    const firstPair = previousStops.current.length === 1 && stops.length === 2
    previousStops.current = stops
    if (!map.current || !change || !props.stops || points.length < 2) return
    if (points !== stops || firstPair) {
      // The action tray shortens the map when the first two pins are set.
      // Measure the resized viewport before framing the pair or routed line.
      fitted.current = false
      map.current.resize()
      fitted.current = true
      frame(map.current, props)
    } else if (changed) {
      // Opening an existing course is not a drag. Retain the initial
      // bounds through rotation until the runner actually edits the path.
      fitted.current = false
    }
  }, [points, stops])

  const editable = Boolean(change)
  const {pins, loop} = useMemo(() => routePins(points, stops, editable), [points, stops, editable])
  useEffect(() => {
    const m = map.current
    if (!m || guiding) return
    const node = m.getContainer()
    const last = stops.length-1
    const markers = new Map<number,Marker>()
    // On a short straight an upright B flag can hide the entire runout.
    // Keep an exact point on the line and offset its label across the lane.
    let brake:Marker|undefined
    let finish:HTMLSpanElement|undefined
    if(runout){
      const cap=document.createElement('span')
      cap.className='rt-runout'
      cap.setAttribute('role','img')
      cap.setAttribute('aria-label','Ende des kartierten Auslaufs')
      brake=new Marker({element:cap}).setLngLat(runout).addTo(m)
    }
    const positionFinish=()=>{
      if(!finish||!runout)return
      const start=m.project(pins[0].point), end=m.project(pins[pins.length-1].point)
      finish.dataset.side=finishCaption(start,end,m.project(runout),node.clientWidth,node.clientHeight)
    }
    const markerAt = ({point,index:i,label}:typeof pins[number]) => {
      const el = document.createElement('span')
      el.className = 'rt-pin' + (i === 0 ? ' is-start' : i === last ? ' is-end' : '')
      el.textContent = label
      el.setAttribute('role','img')
      el.setAttribute('aria-label','Wegpunkt '+label)
      el.addEventListener('click', event => event.stopPropagation())
      if(runout&&i===last){
        finish=el
        el.className='rt-track-finish'
        el.dataset.label=label
        el.textContent=''
        positionFinish()
        return new Marker({element:el}).setLngLat(point).addTo(m)
      }
      const marker = new Marker({element:el, anchor:'bottom', offset:[0,-4], draggable:editable}).setLngLat(point).addTo(m)
      marker.on('dragend', () => {
        const {lng, lat} = marker.getLngLat().wrap()
        if (!validPoint([lng, lat])) {marker.setLngLat(point); return}
        const current = latest.current
        current.change?.((current.stops ?? current.points).map((pt,j) =>
          i === j || (loop && !i && j === last) ? [lng,lat] : pt))
      })
      return marker
    }
    const syncPins = () => {
      // A routed path can contain up to 2,048 bends. Keep the line intact,
      // but only mount distinct, reachable handles. Zoom reveals finer edits.
      const visible = new Set<number>()
      const {clientWidth,clientHeight} = node
      const occupied = pins.filter(p => p.index===0 || p.index===last).map(p=>m.project(p.point))
      for (const pin of pins) {
        const {index} = pin
        if (pins.length>3 && index!==0 && index!==last) {
          const pixel = m.project(pin.point)
          if (pixel.x<0 || pixel.x>clientWidth || pixel.y<0 || pixel.y>clientHeight ||
              occupied.some(p=>Math.abs(p.x-pixel.x)<40 && Math.abs(p.y-pixel.y)<40)) continue
          occupied.push(pixel)
        }
        visible.add(index)
        if (!markers.has(index)) markers.set(index,markerAt(pin))
      }
      markers.forEach((marker,index)=>{
        if (!visible.has(index)) {marker.remove();markers.delete(index)}
      })
    }
    syncPins()
    if(runout)m.on('moveend',positionFinish)
    if (pins.length>3) m.on('moveend',syncPins)
    return () => {
      brake?.remove()
      m.off('moveend',positionFinish)
      m.off('moveend',syncPins)
      markers.forEach(marker => marker.remove())
    }
  }, [pins, loop, stops, editable, revision, runout, sketch, sessionSignal,guiding])

  useEffect(() => {
    if (!position || !showLocation) return
    const el = document.createElement('span')
    el.className = 'rt-position'
    el.setAttribute('role','img')
    const weak=position.accuracy>MAX_ACCURACY_M
    if(weak)el.dataset.warning='weak'
    el.setAttribute('aria-label',weak?'Ungenauer GPS-Standort':'Dein GPS-Standort')
    const m=map.current
    const marker = m && new Marker({element:el}).setLngLat(position.point).addTo(m)
    if(m)setRunnerAnchor({node:el,map:m,fix:position})
    const expires = position.sampledAt + OWN_GPS_MAX_FIX_AGE_MS
    const timer = window.setTimeout(() => locateAt(undefined), Math.max(0,expires-Date.now()))
    return () => {
      marker?.remove()
      setRunnerAnchor(undefined)
      window.clearTimeout(timer)
    }
  }, [position, showLocation, revision, sketch, sessionSignal])

  function locate() {
    if (document.visibilityState !== 'visible' || sessionSignal?.aborted) return
    if (!navigator.geolocation) {warn('Standort nicht verfügbar.');return}
    request.current?.abort()
    const c = request.current = new AbortController()
    const fail = (error?: GeolocationPositionError) => {
      wait(false)
      locateAt(undefined)
      warn(error?.code===1
        ? locationPermission().detail
        : 'Kein aktueller Standort. Prüfe deine GPS-Freigabe oder verschiebe die Karte.')
    }
    wait(true)
    locateAt(undefined)
    warn('')
    readPosition(({coords,timestamp}) => {
      if (document.visibilityState !== 'visible') {wait(false);return}
      const point: Point = [coords.longitude,coords.latitude]
      const age = Date.now()-timestamp
      if (!validPoint(point) || !Number.isFinite(coords.accuracy) || coords.accuracy <= 0 ||
        !Number.isFinite(age) || timestamp < resumeAt.current || age < 0 || age > OWN_GPS_MAX_FIX_AGE_MS) return fail()
      positioned.current = true
      setOverview(false)
      locateAt({point, accuracy:coords.accuracy, sampledAt:timestamp})
      fitted.current = false
      map.current?.jumpTo({center:point, zoom:17})
      wait(false)
    }, fail, {timeout:10000, maximumAge:0, enableHighAccuracy:true},c.signal)
  }

  const supported = !sketch && status !== 'unsupported'
  return <section className="rt-view" data-position={position && showLocation ? true : undefined}>
    <div className="rt-map aero-glass" data-map={status} data-tilted={tilted||undefined}>
      <div ref={host} className="rt-surface" aria-label={runout ? 'Sprint von A nach B, Auslauf gestrichelt' : 'Streckenkarte'}/>
      {supported && !contextLost && props.userId && map.current && climateMap===map.current &&
        <MapClimate key={props.userId} userId={props.userId} map={map.current} course session={sessionSignal}/>}
      {status === 'offline' && !stops.length && !positioned.current && editable &&
        <p className="rt-plot-hint">Wähle deinen Standort oder gib die Koordinaten für Start A ein.</p>}
      {supported && !contextLost && !runout && points.length>1 && !!styleRevision && map.current &&
        <RouteLights map={map.current} points={points} approach={guiding}/>}
      {props.approachOverlay?.(supported && !contextLost && styleRevision ? map.current : undefined)}
      {!supported && !guiding && <LocalPlot alternatives={alternatives} points={points} pins={pins} position={showLocation ? position : undefined} runout={runout}/>}
      {supported && !guiding && !contextLost && !runout && points.length>1 && !!styleRevision && map.current &&
        <MapDirections map={map.current} points={points} stops={stops} position={position}/>}
      {/* Only the explicitly requested fix owns a runner. No stride, heading
          or sensor access is inferred from route stops or the camera centre. */}
      {supported && !contextLost && !sessionSignal?.aborted && props.userId && showLocation && position &&
        runnerAnchor?.fix===position && runnerAnchor.map===map.current &&
        <MapRunner key={props.userId} userId={props.userId} map={runnerAnchor.map} anchor={runnerAnchor.node}
          accuracyMeters={position.accuracy}
          location={{lng:position.point[0],lat:position.point[1]}} warning={position.accuracy>MAX_ACCURACY_M}/>}
      {supported && !guiding && <div className="rt-map-tools">
        <button type="button" aria-label={tilted ? 'In 2D anzeigen' : 'In 3D anzeigen'} aria-pressed={tilted}
          onClick={() => map.current?.easeTo({pitch:tilted ? 0 : coursePitch, bearing:tilted ? 0 : BEARING_DEGREES, duration:300})}>
          {tilted ? '3D' : '2D'}
        </button>
        <button type="button" aria-label="Vergrößern" onClick={() => {fitted.current=false;map.current?.zoomIn()}}><Plus size={19}/></button>
        <button type="button" aria-label="Verkleinern" onClick={() => {fitted.current=false;map.current?.zoomOut()}}><Minus size={19}/></button>
        {(points.length > 0 || stops.length > 0) && <button type="button" aria-label="Ganze Strecke zeigen"
          onClick={() => {fitted.current=true;if (map.current) frame(map.current, props)}}><Maximize size={17}/></button>}
      </div>}
      {showLocation && <button className="rt-locate" type="button" disabled={busy} onClick={locate} aria-label="Standort zentrieren">
        <LocateFixed size={20}/>{busy ? 'Suche …' : position ? '± '+Math.ceil(position.accuracy)+' m' : 'Standort'}
      </button>}
      {status !== 'mapped' ? <div className="rt-state" role="status">
        {sketch ? 'Lokale Skizze' : status === 'loading' ? 'Karte lädt …' : status === 'partial' ? 'Karte lückenhaft' : status === 'empty' ? 'Keine Wege sichtbar' : status === 'offline' ? 'Ohne Kartendaten' : '3D nicht verfügbar'}
      </div> : overview && !stops.length && <div className="rt-state">Ansicht Berlin</div>}
    </div>
    {sketch ? <div className="rt-retry">
      <span>OpenFreeMap erhält IP-Adresse und Kartenausschnitt. Dein Standort kann erkennbar sein.</span>
      <button type="button" onClick={()=>setStatus('loading')}>Karte laden</button>
    </div> : status === 'offline' || status === 'partial' || !supported ? <div className="rt-retry">
      <span>{!supported ? 'Nur Skizze verfügbar.' : status === 'partial' ? 'Karte lückenhaft.' : 'Straßen fehlen.'} {editable ? 'Vor Ort prüfen.' : ''}</span>
      <button type="button" onClick={retry}><RefreshCw size={15}/>Erneut laden</button>
    </div> : null}
    {supported && status !== 'offline' && <div className="rt-attribution">
      <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · {' '}
      <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · {' '}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
    </div>}
    {notice && <p role="status" className="st-note">{notice}</p>}
    {change && <>
      {position && showLocation && <button type="button" className="aero-button" onClick={() => {
        if (!request.current || document.visibilityState !== 'visible') return
        const age = Date.now()-position.sampledAt
        if (age < 0 || age > OWN_GPS_MAX_FIX_AGE_MS) {locateAt(undefined);warn('Bitte Standort aktualisieren.');return}
        change([...stops,position.point])
      }}><MapPinPlus size={17}/>Standort als {stops.length ? 'Wegpunkt' : 'Start'}</button>}
      <details className="rt-manual">
        <summary title="Wegpunkt per Koordinaten"><MapPinPlus size={19} aria-hidden/><span>Wegpunkt per Koordinaten</span></summary>
        <form className="st-box aero-glass" onSubmit={event => {
          event.preventDefault()
          const point = parseRouteCoordinates(manual)
          if (!point) {setInvalidPair(true);return}
          setInvalidPair(false)
          positioned.current = true
          change([...stops,point])
          if (map.current) frame(map.current, {points:[...stops, point]})
          setManual(''); warn(''); setOverview(false)
        }}>
          <label>Breitengrad, Längengrad<input required autoComplete="off" spellCheck={false} aria-describedby={coordinateHint} aria-invalid={invalidPair}
            placeholder="52,5200; 13,4050" value={manual} onChange={event => {
              setManual(event.target.value)
              setInvalidPair(false)
            }}/></label>
          {invalidPair
            ? <p id={coordinateHint} role="status">Breiten- und Längengrad prüfen. Bei Dezimalkommas mit Semikolon trennen.</p>
            : <span id={coordinateHint} hidden>Bei Dezimalkommas mit Semikolon trennen, zum Beispiel 52,5200; 13,4050.</span>}
          <button className="aero-button">Wegpunkt hinzufügen</button>
        </form>
      </details>
    </>}
  </section>
}
