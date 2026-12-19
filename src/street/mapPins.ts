import type { Point } from './geometry'
import { isClosedCourse } from './courseShape.ts'

// Keep the index in the user's stops array even when routing moves an
// endpoint onto a footway. A pending request has pins but no polyline.
export function routePins(points: Point[], stops: Point[], editable: boolean) {
  const last = stops.length-1
  const start = points[0] ?? stops[0]
  const end = points[points.length-1] ?? stops[last]
  const together = last > 0 && isClosedCourse(points.length ? points : stops)
  const loop = isClosedCourse(stops)
  const pins: {index:number, point:Point, label:string}[] = []
  stops.forEach((point,index) => {
    if ((!editable && index !== 0 && index !== last) || (together && index === last)) return
    const label = index === 0 ? together ? 'A/B' : 'A' : index === last ? 'B' : String(index)
    pins.push({index, point:index === 0 ? start : index === last ? end : point, label})
  })
  return {pins, loop}
}

type Pixel = {x:number,y:number}

// Only move the caption. The 10 px timing dot and the end of the runout
// stay on the projected course. Dimensions follow routeMap.css in CSS px.
export function finishCaption(start:Pixel, end:Pixel, tail:Pixel, width:number, height:number) {
  const dx=tail.x-end.x, dy=tail.y-end.y
  const side=end.x<(width-65)/2?'right':'left'
  const other=side==='right'?'left':'right'
  const order=Math.abs(dx)>=Math.abs(dy)?['above',side,other]:[side,other,'above']
  const offset=29/2+9
  let best=order[0], clearance=-Infinity
  for (const candidate of order) {
    const x=end.x+(candidate==='above'?0:candidate==='left'?-offset:offset)
    const y=end.y-(candidate==='above'?offset:0)
    // The start pin is bottom anchored, with a 4 px tip below its 36 px circle.
    const fromStart=Math.hypot(x-start.x,y-(start.y-22))-37
    // Keep the entire runout visible, even when it runs diagonally.
    const along=Math.max(0,Math.min(1,((x-end.x)*dx+(y-end.y)*dy)/(dx*dx+dy*dy||1)))
    const fromLine=Math.hypot(x-end.x-along*dx,y-end.y-along*dy)-20
    const fromTail=Math.hypot(x-tail.x,y-tail.y)-22
    const fromEdge=Math.min(x,y,width-55-x,height-y)-18
    const space=Math.min(fromStart,fromLine,fromTail,fromEdge)
    if(space>=0)return candidate
    if(space>clearance){best=candidate;clearance=space}
  }
  return best
}
