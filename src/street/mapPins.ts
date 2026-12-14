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
