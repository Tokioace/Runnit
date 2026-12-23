import { haversineMeters, MAX_ACCURACY_M, MAX_LIVE_FIX_AGE_MS } from '../lib/sprintGps.ts'
export type Point = [number,number] // longitude, latitude
export type Fix = { point: Point, accuracy: number, ms: number }
export type Progress = {m:number, ms:number}
export function meters([longitude,latitude]:Point, [lng,lat]:Point) {
  return haversineMeters({latitude,longitude,timestampMs:0,accuracyM:0},{latitude:lat,longitude:lng,timestampMs:0,accuracyM:0})
}
export function validPoint(p:unknown):p is Point {
  return Array.isArray(p) && p.length===2 && p.every(Number.isFinite) && Math.abs(p[0])<=180 && Math.abs(p[1])<=85
}
// Enter latitude first. Only an explicit semicolon frees the comma for decimals.
export function parseRouteCoordinates(input:string):Point|null {
  const text=input.trim()
  const fields=text.split(text.includes(';')?';':text.includes(',')?',':/\s+/)
  if(fields.length!==2)return null
  const [lat,lng]=fields.map(value=>value.trim())
  const decimal=/^[+-]?(?:\d+(?:[.,]\d+)?|\.\d+)$/
  if(!decimal.test(lat)||!decimal.test(lng))return null
  const point:Point=[Number(lng.replace(',','.')),Number(lat.replace(',','.'))]
  return validPoint(point)?point:null
}
export function cumulative(points:Point[]) {
  let total = 0
  return points.map((p,i)=> i ? total+=meters(points[i-1],p) : 0)
}
export function lengthOf(points:Point[]) {
  return cumulative(points).pop() || 0
}
// An unranked runner may pass B between fixes. Test the crossing of the
// perpendicular finish line, retaining the actual later fix as the time.
function crossesFinish(a:Point, b:Point, last:Fix, fix:Fix) {
  const scale=Math.cos(b[1]*Math.PI/180)
  const x=(b[0]-a[0])*scale, y=b[1]-a[1]
  const side=(p:Point)=>(p[0]-b[0])*scale*x+(p[1]-b[1])*y
  const before=side(last.point), after=side(fix.point)
  if(before>=0 || after<0) return false
  const t=-before/(after-before)
  const crossing:Point=[
    last.point[0]+t*(fix.point[0]-last.point[0]),
    last.point[1]+t*(fix.point[1]-last.point[1]),
  ]
  return meters(crossing,b)<=Math.min(last.accuracy,fix.accuracy)+2
}
const projectionTieM=1e-6
const progressTieM=.001

// Check each crossed waypoint against the observations during that step.
// Opposite sides of a narrow bend can otherwise match its endpoints.
function coversBends(path:Point[], distances:number[], from:number, to:number, last:Fix, fix:Fix, scale:number){
  const a=last.point, b=fix.point
  const x=(b[0]-a[0])*scale, y=b[1]-a[1]
  for(let i=1;i<path.length-1 && distances[i]<to;i++){
    if(distances[i]<=from)continue
    const corner=path[i]
    const ratio=Math.max(0,Math.min(1,((corner[0]-a[0])*scale*x+(corner[1]-a[1])*y)/(x*x+y*y||1)))
    const off=meters(corner,[a[0]+ratio*(b[0]-a[0]),a[1]+ratio*y])
    if(off>Math.max(last.accuracy,fix.accuracy)+4)return false
  }
  return true
}

// Two visits to one point also occur at ordinary crossings. A straight
// out-and-back has a vertex halfway between the visits, with no detour
// on either side. Allow for different waypoint splits on the two legs.
function straightReturn(path:Point[], distances:number[], first:number, last:number,
                        point:Point, from:number, to:number) {
  const leg=(to-from)/2
  for(let i=first;i<last;i++){
    if(Math.abs(distances[i]-from-leg)<=progressTieM &&
       Math.abs(meters(point,path[i])-leg)<=progressTieM) return true
  }
  return false
}

// Keep the earliest reachable projection at crossings and loop starts.
export function routeTracker(path:Point[], mode?:'private-training') {
  if(path.length<2 || !path.every(validPoint)) throw Error('Strecke unvollständig')
  const distances=cumulative(path)
  const total=distances[path.length-1]
  let last:Fix | undefined
  // One observation can match both sides of a straight turnaround. Keep
  // the reachable alternative for the very next fix, never in the trace.
  let alternate:{segment:number,m:number}|undefined
  let m=0, finished=false, turnPending=false
  const trace:Progress[]=[]
  return (fix:Fix) => {
    if(finished || !fix || !validPoint(fix.point) || !Number.isSafeInteger(fix.ms) || fix.ms<0 ||
      !Number.isFinite(fix.accuracy) || fix.accuracy<=0 || fix.accuracy>MAX_ACCURACY_M) throw Error('GPS unzuverlässig')
    if(!last) {
      if(fix.ms!==0 || meters(fix.point,path[0])>fix.accuracy+3) throw Error('Bitte zu Start A gehen')
    } else {
      const dt=fix.ms-last.ms
      if(dt<=0 || dt>MAX_LIVE_FIX_AGE_MS) throw Error('GPS-Lücke')
      const movement=meters(last.point,fix.point)
      const reach=dt*.012
      if(movement>reach+fix.accuracy+last.accuracy) throw Error('Unplausible Bewegung')
      let best=Infinity, next=m, segment=0, ambiguous=false
      let projected:Point | undefined, candidate:typeof alternate
      const scale=Math.cos(fix.point[1]*Math.PI/180)
      const maxM=m+reach+fix.accuracy
      const returnMax=Math.max(maxM,(alternate?.m??m)+reach)
      for(let i=1;i<path.length && distances[i-1]<=returnMax;i++){
        if(distances[i]<m-fix.accuracy) continue
        const a=path[i-1], b=path[i], x=(b[0]-a[0])*scale, y=b[1]-a[1]
        const t=Math.max(0,Math.min(1,(((fix.point[0]-a[0])*scale*x+(fix.point[1]-a[1])*y)/(x*x+y*y || 1))))
        const along=distances[i-1]+t*(distances[i]-distances[i-1])
        if(along>returnMax || along<m-fix.accuracy) continue
        const point:Point=[a[0]+t*(b[0]-a[0]),a[1]+t*y]
        const off=meters(fix.point,point)
        if(along>maxM){
          // A held distance can make the next step look too long. Only
          // recover on the same return segment, moving forward, when no
          // ordinary projection fits. Never seed a new alternative here.
          if(alternate?.segment===i && along>alternate.m && best===Infinity && off<=fix.accuracy){
            best=off;next=along;segment=i
          }
          continue
        }
        // A completed leg can still be within GPS accuracy. Only prefer
        // the return projection when the confirmed distance has reached
        // the turnaround (the midpoint between these two projections).
        const sameReturn=projected && m>0 && Math.abs(off-best)<=projectionTieM &&
          meters(projected,point)<=projectionTieM &&
          straightReturn(path,distances,segment,i,point,next,along)
        const retracing=sameReturn && next<m && (next+along)/2<=m+progressTieM
        if(off+projectionTieM<best || retracing){
          best=off;next=along;projected=point;segment=i
          ambiguous=false;candidate=undefined
        }else if(sameReturn && (next+along)/2>Math.max(m,next)+progressTieM){
          // Either a stop before the turn or a return between fixes.
          // Pause live comparisons only. Never infer a new trace point.
          if(next<=m)ambiguous=true
          // Every step of the alternative must be possible at 12 m/s
          // without spending the accuracy margin. At a high sample rate
          // the two legs can still overlap on several successive fixes.
          const continuing=alternate?.segment===i && along>=alternate.m && along<=alternate.m+reach
          if(!candidate && off<=fix.accuracy && along<=fix.ms*.012 &&
             (continuing || (along<=m+reach && coversBends(path,distances,m,along,last,fix,scale)))){
            candidate={segment:i,m:along}
          }
        }
      }
      // Only relax proximity to B if the nearest reachable projection is
      // already the endpoint. Keep speed, direction and all bend checks.
      const crossed=mode==='private-training' && next===total && fix.ms*.012>=total &&
        crossesFinish(path[path.length-2],path[path.length-1],last,fix)
      if((!crossed && best>fix.accuracy+4) || next>fix.ms*.012+fix.accuracy) throw Error('Strecke verlassen oder abgekürzt')
      // Only a continuous return on that exact segment has already
      // passed the bend check. All other paths must prove it now.
      const onReturn=alternate?.segment===segment && next>alternate.m &&
        next<=alternate.m+reach && best<=fix.accuracy
      if(!onReturn && !coversBends(path,distances,m,next,last,fix,scale))
        throw Error('Kurve nicht ausreichend erfasst')
      // Shorter sampling intervals shrink the search window. Do not
      // resume a paused comparison until progress actually advances.
      turnPending=ambiguous || (turnPending && next<=m+progressTieM)
      alternate=candidate && candidate.m>Math.max(m,next) ? candidate : undefined
      m=Math.max(m,next)
      finished=crossed || (m>=total-1 && meters(fix.point,path[path.length-1])<=fix.accuracy+2 && fix.ms*.012>=total)
      if(finished) m=total
    }
    last=fix
    if(mode!=='private-training') trace.push({m,ms:fix.ms})
    return {m,finished,trace,turnPending:turnPending&&!finished,returnLimitM:finished?undefined:alternate?.m}
  }
}
export function atTime(trace: Progress[], ms:number){
  let i=0, hi=trace.length
  while(i<hi){
    const mid=(i+hi)>>>1
    if(trace[mid].ms<ms)i=mid+1
    else hi=mid
  }
  if(i===trace.length) return trace[trace.length-1]?.m ?? 0
  if(!i) return trace[0].m
  const a=trace[i-1], b=trace[i]
  return a.m+(b.m-a.m)*(ms-a.ms)/(b.ms-a.ms)
}
