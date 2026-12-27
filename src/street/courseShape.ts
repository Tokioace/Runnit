import { km } from './courseUnits.ts'
import { lengthOf, meters, type Point } from './geometry.ts'

// Only a shared coordinate is a single start/finish. Nearby endpoints
// still have distinct pins, even when the thumbnail rounds them together.
export function isClosedCourse(points:readonly Point[]) {
  const first=points[0], last=points[points.length-1]
  return points.length>1 && first[0]===last[0] && first[1]===last[1]
}

export function courseSummary(points:Point[],stops:Point[]) {
  const distance=points.length?km(lengthOf(points)):''
  const loop=isClosedCourse(points)
  return {distance,loop,requestedLoop:isClosedCourse(stops),defaultName:(loop?'Rundkurs':'Street Run')+' · '+distance}
}

// Only the explicit close action may move B. Avoid creating a final
// segment shorter than the two metres required between waypoints.
export function closeCourse(stops:Point[]) {
  if(stops.length<3||isClosedCourse(stops))return stops
  const near=meters(stops[0],stops[stops.length-1])<2
  if(near&&meters(stops[0],stops[stops.length-2])<2)return stops
  return [...(near?stops.slice(0,-1):stops),stops[0]]
}
