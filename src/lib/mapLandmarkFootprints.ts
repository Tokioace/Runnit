import {MercatorCoordinate} from 'maplibre-gl'
import type {cityLot} from './mapBlocks.ts'
import type {LandmarkKind} from './mapLandmarkKind.ts'
import type {LandmarkFrame} from './mapLandmarkMesh.ts'

export type XY=readonly [number,number]
export type Shape={rings:XY[][];left:number;right:number;top:number;bottom:number}
export type Site=NonNullable<ReturnType<typeof cityLot>> & {sourceHeight?:number;kind?:LandmarkKind;zoningFallback?:boolean}

export function localPoint(p:number[],origin:MercatorCoordinate):XY|undefined{
  const [lng,lat]=p
  if(!Number.isFinite(lng+lat)||Math.abs(lat)>85.052||Math.abs(lng)>180)return
  const projected=MercatorCoordinate.fromLngLat([lng,lat])
  const dx=projected.x-origin.x,unit=origin.meterInMercatorCoordinateUnits()
  return [(dx-Math.round(dx))/unit,(projected.y-origin.y)/unit]
}

export function bounds(rings:XY[][]):Shape{
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(const [x,y] of rings[0]){
    left=Math.min(left,x);right=Math.max(right,x)
    top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
  return {rings,left,right,top,bottom}
}

export function inside({rings,left,right,top,bottom}:Shape,x:number,y:number){
  if(x<left||x>right||y<top||y>bottom)return false
  let hit=false
  for(const ring of rings){
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[j],b=ring[i]
      if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit
    }
  }
  return hit
}

// A narrow annex can partly overlap a buffered building tile even when
// neither centre lies in the other building. Shared walls and courtyards
// are fine. Only reject a second model when their interiors overlap.
export function overlapsLot(a:Shape,b:Shape){
  const l=Math.max(a.left,b.left),r=Math.min(a.right,b.right)
  const t=Math.max(a.top,b.top),d=Math.min(a.bottom,b.bottom)
  if(r-l<.001||d-t<.001)return false
  const x=(l+r)/2,y=(t+d)/2
  if(inside(a,x,y)&&inside(b,x,y))return true
  const cross=([x,y]:XY,[u,v]:XY,[px,py]:XY)=>(u-x)*(py-y)-(v-y)*(px-x)
  const between=(u:number,v:number)=>u*v< -1e-10
  for(const ar of a.rings)for(let i=0,j=ar.length-1;i<ar.length;j=i++){
    const p=ar[j],q=ar[i]
    if(Math.min(p[0],q[0])>r||Math.max(p[0],q[0])<l||
      Math.min(p[1],q[1])>d||Math.max(p[1],q[1])<t)continue
    for(const br of b.rings)for(let k=0,h=br.length-1;k<br.length;h=k++){
      const u=br[h],v=br[k]
      if(between(cross(p,q,u),cross(p,q,v))&&between(cross(u,v,p),cross(u,v,q)))return true
    }
  }
  return false
}

// Find a stable long axis, even for an oval venue. Do not rotate a
// building when the user turns the camera. All calculations are in metres.
export function orientedBounds(site:Site):LandmarkFrame {
  const ring=site.rings[0]
  let area=Infinity
  let result:LandmarkFrame
  for(let i=0;i<ring.length;i+=Math.ceil(ring.length/64)){
    const [x,y]=ring[i],[u,v]=ring[(i+1)%ring.length]
    const theta=Math.atan2(v-y,u-x)
    const c=Math.cos(theta),s=Math.sin(theta)
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity
    for(const [px,py] of ring){
      const a=c*px+s*py,h=-s*px+c*py
      l=Math.min(l,a);r=Math.max(r,a);t=Math.min(t,h);b=Math.max(b,h)
    }
    const size=(r-l)*(b-t)
    if(size>=area-.0001)continue
    area=size
    let angle=theta+(b-t>r-l?Math.PI/2:0)
    angle-=Math.PI*Math.floor(angle/Math.PI+.5)
    result={x:(c*(l+r)-s*(t+b))/2,y:(s*(l+r)+c*(t+b))/2,
      angle,width:Math.max(r-l,b-t),depth:Math.min(r-l,b-t),seed:site.seed,height:site.height}
  }
  return result!
}

// The bounding box alone could cover a footpath, adjoining house or
// courtyard. Reject any rectangle cut by a boundary, including tiny holes.
function fits(box:Shape,x:number,y:number,a:number,b:number){
  if(!inside(box,x,y))return false
  for(const ring of box.rings){
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [u,v]=ring[i],[r,s]=ring[j]
      if(Math.max(u,r)<=x-a||Math.min(u,r)>=x+a||Math.max(v,s)<=y-b||Math.min(v,s)>=y+b)continue
      if(Math.abs((x-u)*(v-s)-(y-v)*(u-r))<a*Math.abs(v-s)+b*Math.abs(u-r))return false
    }
  }
  return true
}

export function fitLandmark(site:Site,f=orientedBounds(site)){
  const c=Math.cos(f.angle),s=Math.sin(f.angle)
  const {width:w,depth:d}=f
  const plan=bounds(site.rings.map(ring=>ring.map(([x,y])=>[
    (x-f.x)*c+(y-f.y)*s,(y-f.y)*c-(x-f.x)*s] as XY)))
  // Model the main wing of a school or church inside its real outline.
  let best:LandmarkFrame|undefined,area=0
  const anchors=[[0,0],[-.2,0],[.2,0],[0,-.24],[0,.24],[-.24,-.24],[.24,.24],[-.24,.24],[.24,-.24]]
  // The main volume on an elongated courtyard block often lies beyond
  // the inner rows of samples. Test both wings without spanning the void.
  if(plan.rings.length>1&&w>=d*1.55)anchors.push([0,-.36],[0,.36])
  for(const [u,v] of anchors){
    const x=u*w,y=v*d
    for(const [fw,fd] of [[1,1],[1,.65],[.63,1],[1,.41],[.45,1]]){
      const width=w*Math.min(1-2*Math.abs(u),fw),depth=d*Math.min(1-2*Math.abs(v),fd)
      if(width*depth<=area)continue
      let lo=0,hi=.998
      for(let step=0;step<6;step++){
        const k=step?(lo+hi)*.5:hi
        if(fits(plan,x,y,width*k*.5,depth*k*.5))lo=k
        else hi=k
        if(lo===hi)break
      }
      if(width*depth*lo*lo<=area)continue
      area=width*depth*lo*lo
      best={...f,x:f.x+x*c-y*s,y:f.y+x*s+y*c,width:Math.max(width,depth)*lo,
        depth:Math.min(width,depth)*lo,angle:f.angle+(depth>width?Math.PI/2:0)}
      if(area>=w*d*.99)return best
    }
  }
  return best
}
