import type { Point } from './geometry'
import type { routePins } from './mapPins'

// LocalPlot's 300 × 180 viewBox leaves 28 units around the projected
// route. Keep the anchors fixed and move only colliding 14-radius badges.
export function sketchPins(pins:ReturnType<typeof routePins>['pins'], project:(point:Point)=>Point) {
  const marks=pins.map(({point,index,label})=>{
    const [x,y]=project(point)
    return {index,label,x,y,cx:x,cy:y}
  })
  const a=marks[0], b=marks[marks.length-1]
  if(a?.label!=='A'||b?.label!=='B'||Math.hypot(a.x-b.x,a.y-b.y)>=32)return marks
  if(Math.min(a.x,b.x)>=40&&Math.max(a.x,b.x)<=260){
    const dx=a.x<b.x||(a.x===b.x&&a.y<b.y)?-24:24
    a.cx+=dx
    b.cx-=dx
  }else if(Math.min(a.y,b.y)>=40&&Math.max(a.y,b.y)<=140){
    const dy=a.y<b.y?-24:24
    a.cy+=dy
    b.cy-=dy
  }else{
    // At a corner the two inward directions are perpendicular.
    const dx=a.x<150?24:-24, dy=a.y<90?24:-24
    const [horizontal,vertical]=(a.x-b.x)*dx>=(a.y-b.y)*dy?[a,b]:[b,a]
    horizontal.cx+=dx
    vertical.cy+=dy
  }
  return marks
}
