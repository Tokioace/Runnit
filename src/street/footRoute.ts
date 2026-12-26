import { lengthOf, meters, validPoint, type Point } from './geometry.ts'

export type Walk = {points:Point[], seconds:number, distance:number, snap:number}
export const MAX_STOPS=20
const MAX_SNAP=35
const ROUTER='https://routing.openstreetmap.de/routed-foot/route/v1/driving/'

// The server is the FOSSGIS pedestrian OSRM instance. Its API uses the
// generic /driving/ profile name even on the separate routed-foot instance.
export function footURL(stops:Point[]){
  if(stops.length<2||stops.length>MAX_STOPS||!stops.every(validPoint))throw Error('Setze 2 bis 20 Wegpunkte.')
  if(lengthOf(stops)>50000)throw Error('Die Strecke ist länger als 50 km.')
  if(stops.some((p,i)=>i>0&&meters(p,stops[i-1])<2))throw Error('Verschiebe doppelte Wegpunkte.')
  const url=new URL(ROUTER+stops.map(p=>p.map(c=>c.toFixed(6)).join(',')).join(';'))
  url.search=new URLSearchParams({geometries:'geojson',overview:'full',alternatives:'true',steps:'false',
    radiuses:stops.map(()=>String(MAX_SNAP)).join(';')}).toString()
  return url
}

// Keep the snapped endpoints. Reduce redundant shape vertices only within
// the precision of the walking graph. Never truncate a long course to fit.
function simplify(points:Point[]){
  const keep=new Set([0,points.length-1])
  const spans=[[0,points.length-1]]
  while(spans.length){
    const [a,b]=spans.pop()!
    const start=points[a], end=points[b], scale=Math.cos(start[1]*Math.PI/180)
    const x=(end[0]-start[0])*scale, y=end[1]-start[1]
    let furthest=-1, deviation=1.15
    for(let i=a+1;i<b;i++){
      const point=points[i]
      const t=Math.max(0,Math.min(1,(((point[0]-start[0])*scale*x+(point[1]-start[1])*y)/(x*x+y*y||1))))
      const gap=meters(point,[start[0]+t*(end[0]-start[0]),start[1]+t*y])
      if(gap>deviation){furthest=i;deviation=gap}
    }
    if(furthest>0){
      keep.add(furthest)
      if(keep.size>2048)return null
      spans.push([a,furthest],[furthest,b])
    }
  }
  const compact:Point[]=[points[0]]
  for(let i=1;i<points.length-1;i++){
    if(keep.has(i)&&meters(points[i],compact[compact.length-1])>=2)compact.push(points[i])
  }
  const end=points[points.length-1]
  while(compact.length>1&&meters(end,compact[compact.length-1])<2)compact.pop()
  compact.push(end)
  return compact
}

export function routeIssue(points:Point[]){
  if(points.length<2)return 'Setze Start A und Ziel B.'
  if(points.length>2048||!points.every(validPoint))return 'Zu viele oder ungültige Wegpunkte.'
  if(points.some((p,i)=>i&&meters(points[i-1],p)<2))return 'Zwei Punkte liegen zu dicht beieinander. Verschiebe oder entferne einen.'
  const m=lengthOf(points)
  if(m<50||m>50000)return 'Wähle eine Strecke zwischen 50 m und 50 km.'
  return ''
}

// Smallest possible maximum offset for the requested stops, in order.
// A later, closer crossing may come too late to visit the next stop.
// Fix both endpoints. Traverse stops backwards so each vertex can serve
// at most one stop, with only one running value per requested stop.
function orderedSnap(stops:Point[],raw:Point[]){
  const last=stops.length-1
  if(last<1||last>=MAX_STOPS||raw.length<stops.length)return Infinity
  const ends=Math.max(meters(stops[0],raw[0]),meters(stops[last],raw[raw.length-1]))
  if(last===1||ends>MAX_SNAP)return ends
  const best=new Float64Array(last).fill(Infinity)
  best[0]=ends
  for(let j=1;j<raw.length-1;j++){
    for(let i=Math.min(j,last-1);i>=1;i--){
      if(best[i-1]>=best[i]||best[i-1]>MAX_SNAP)continue
      best[i]=Math.min(best[i],Math.max(best[i-1],meters(stops[i],raw[j])))
    }
    if(best[last-1]===ends)break
  }
  return best[last-1]
}

function samePath(a:Point[],b:Point[]){
  if(a===b)return true
  return a.length===b.length && a.every(([x,y],i)=>x===b[i][0] && y===b[i][1])
}

type Candidate={duration:number,distance:number,geometry:{type:string,coordinates:Point[]}}
export function pedestrianChoices(stops:Point[],body:{code:string,routes?:Candidate[]}):Walk[]{
  if(body?.code!=='Ok'||!Array.isArray(body.routes))throw Error('Kein durchgehender Fußweg gefunden. Setze die Punkte näher an Wege.')
  const walks:Walk[]=[]
  let reason='Keine geeignete Fußverbindung. Verschiebe Start oder Ziel.'
  for(const r of body.routes.slice(0,5)){
    const raw=r?.geometry?.coordinates
    if(r?.geometry?.type!=='LineString'||!Array.isArray(raw)||raw.length<2||raw.length>20000||!raw.every(validPoint)||
       !Number.isFinite(r.duration)||r.duration<=0||!Number.isFinite(r.distance)||r.distance<=0)continue
    // Consecutive copies of a junction are a single visit, even at A or B.
    // Keep later returns to that junction on a loop or out-and-back route.
    const path=raw.filter(([x,y],i)=>i===0||x!==raw[i-1][0]||y!==raw[i-1][1])
    const snap=orderedSnap(stops,path)
    if(snap>MAX_SNAP){reason='Der Fußweg erreicht nicht alle Punkte in der gewählten Reihenfolge.';continue}
    const points=simplify(path)
    if(!points){reason='Zu viele Kurven. Teile die Strecke in kürzere Abschnitte.';continue}
    const issue=routeIssue(points)
    if(issue){reason=issue;continue}
    const distance=lengthOf(points)
    if(Math.abs(distance-r.distance)>Math.max(6,r.distance*.04))continue
    walks.push({points,distance,seconds:r.duration,snap})
  }
  if(!walks.length)throw Error(reason)
  // Different samples can simplify to the same editable line. Keep the
  // fastest full proposal, including its own waypoint offsets.
  walks.sort((a,b)=>a.seconds-b.seconds)
  return walks.filter((walk,i)=>walks.findIndex(other=>samePath(other.points,walk.points))===i)
}

let lastRequest=-Infinity
export async function planWalk(stops:Point[],signal:AbortSignal){
  const url=footURL(stops)
  if(performance.now()-lastRequest<1100)throw Error('Warte kurz, bevor du neu berechnest.')
  lastRequest=performance.now()
  let response:Response
  try{
    // The chosen stops are in the URL. Only the provider named in the
    // editor should receive them, even if its endpoint moves.
    response=await fetch(url,{signal,credentials:'omit',cache:'no-store',redirect:'error',
      referrerPolicy:'strict-origin-when-cross-origin'})
  }catch{
    throw Error('Fußwegdienst nicht erreichbar. Erneut versuchen oder manuell planen.')
  }
  if(response.status===429)throw Error('Der Fußwegdienst ist ausgelastet. Bitte später erneut versuchen.')
  if(!response.ok&&response.status!==400)throw Error('Fußwegdienst momentan nicht verfügbar.')
  const body=await response.json().catch(()=>null)
  return pedestrianChoices(stops,body)
}
