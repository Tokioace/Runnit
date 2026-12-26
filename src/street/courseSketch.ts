import type { Point } from './geometry'

// Only for the small directory illustration. No rounded points are used
// in distance calculation, editing, a replay or a live course.
export function courseSketch(points: Point[]) {
  let west=Infinity,east=-Infinity,north=-Infinity,south=Infinity
  for(const [lon,lat] of points){
    west=Math.min(west,lon);east=Math.max(east,lon)
    south=Math.min(south,lat);north=Math.max(north,lat)
  }
  const cos=Math.cos(north*Math.PI/180)
  const dx=(east-west)*cos,dy=north-south
  const scale=dx||dy?Math.min(64/dx,30/dy):0
  let first='',last='',line=''
  for(const [lon,lat] of points){
    const x=45+((lon-west)*cos-dx/2)*scale
    const y=30+((north-lat)-dy/2)*scale
    // A tenth of a viewBox unit is about one tenth of a CSS pixel.
    const token=Math.round(x*10)/10+','+Math.round(y*10)/10
    if(token===last)continue
    if(!first)first=token
    line+=(line?' ':'')+token
    last=token
  }
  return {first,last,line}
}
