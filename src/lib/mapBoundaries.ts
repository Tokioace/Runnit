import {MercatorCoordinate,type Map as GLMap} from 'maplibre-gl'
import type * as GeoJSON from 'geojson'
import {stride} from './mapBlocks.ts'
import {localPoint,type XY} from './mapLandmarkFootprints.ts'
import {landmarkMesh,type LandmarkMesh} from './mapLandmarkMesh.ts'

type Kind='hedge'|'wall'|'fence'
type Span={a:XY;b:XY;kind:Kind;height:number;distance:number}
const radius=280,limit=3600
const tag=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():''

function boundary(p:GeoJSON.GeoJsonProperties):Kind|undefined{
  if(!p)return
  const explicit=tag(p.barrier)
  for(const value of explicit?[explicit]:[tag(p.class),tag(p.subclass),tag(p.natural)]){
    if(value==='wall'||value==='retaining_wall'||value==='city_wall')return 'wall'
    if(value==='fence'||value==='hedge')return value
  }
}

// Keep even a line which crosses the view with both ends outside. Clip
// along its measured axis, never snap to a neighbouring lot or park edge.
function nearby(a:XY,b:XY,kind:Kind,height:number):Span|undefined{
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)
  if(length<.1||length>50000)return
  const u=dx/length,v=dy/length
  const centre=-a[0]*u-a[1]*v,offset=a[0]*v-a[1]*u
  if(Math.abs(offset)>=radius)return
  const reach=Math.sqrt(radius*radius-offset*offset)
  const start=Math.max(0,centre-reach),end=Math.min(length,centre+reach)
  if(end-start<.1)return
  const distance=offset*offset+Math.max(0,start-centre,centre-end)**2
  return {a:[a[0]+u*start,a[1]+v*start],b:[a[0]+u*end,a[1]+v*end],kind,height,distance}
}

function draw(m:LandmarkMesh,kind:Kind){
  const x=m.width/2,h=m.height
  if(kind==='fence'){
    // The open gaps between rails are real, even against a lit façade.
    const n=Math.ceil(m.width/3),half=Math.min(.09,x*.25)
    for(let i=0;i<=n;i++){
      const u=(2*i/n-1)*(x-half)
      m.quad([u-half,0,0],[u+half,0,0],[u+half,0,h],[u-half,0,h],0xddfaff,.3)
      m.quad([u,-.075,0],[u,.075,0],[u,.075,h],[u,-.075,h],0x508bb4,.2)
    }
    for(const z of [.29,.86]){
      m.quad([-x,-.06,h*z],[x,-.06,h*z],[x,-.06,h*(z+.11)],[-x,-.06,h*(z+.11)],0x33bbef,.56)
      m.quad([-x,-.09,h*(z+.11)],[x,-.09,h*(z+.11)],[x,.09,h*(z+.11)],[-x,.09,h*(z+.11)],0xb1ffff,.74)
    }
    return
  }
  const hedge=kind==='hedge',edge=m.depth/2,top=hedge?edge*.58:edge
  const bevel=h*(hedge?.78:.86)
  for(const side of [-1,1]){
    const y=side*edge,t=side*top,end=side*x
    m.quad([-x,y,0],[x,y,0],[x,y,bevel],[-x,y,bevel],hedge?0x0d9445:0x688dad,.08)
    m.quad([-x,y,bevel],[x,y,bevel],[x,t,h],[-x,t,h],hedge?0x86d824:0x47eeff,hedge?.15:.76)
    m.quad([end,-edge,0],[end,edge,0],[end,edge,bevel],[end,-edge,bevel],hedge?0x167b49:0x5b779b,.08)
    m.quad([end,-edge,bevel],[end,edge,bevel],[end,top,h],[end,-top,h],hedge?0x86d824:0x47eeff,.27)
  }
  m.quad([-x,-top,h],[x,-top,h],[x,top,h],[-x,top,h],hedge?0xbdff3a:0xe9ffff,hedge?.2:.48)
}

// Source layers are already in memory. An omitted barrier, a point, or
// the outline of an area is never evidence of a physical boundary.
export function mappedBoundaries(map:GLMap,source:string,origin:MercatorCoordinate,triangles:number[],extra:GeoJSON.Feature[]=[]){
  if(!(map.getZoom?.()>=16))return
  const spans=new Map<string,Span>()
  const key=([x,y]:XY)=>Math.round(x*20)+'/'+Math.round(y*20)
  let budget=12000
  function collect(features:GeoJSON.Feature[]){
    for(const f of features){
      const kind=boundary(f.properties)
      if(!kind)continue
      const g=f.geometry
      const lines=g?.type==='LineString'?[g.coordinates]:g?.type==='MultiLineString'?g.coordinates:[]
      const raw=f.properties?.height
      const height=typeof raw==='number'?raw:Number(tag(raw).replace(/\s*m$/,''))
      const h=Number.isFinite(height)&&height>0?Math.min(4,height):kind==='wall'?1.7:kind==='hedge'?1.32:1.16
      for(const line of lines){
        let last:XY|undefined
        for(const p of line){
          if(--budget<0)return
          const point=Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])?localPoint(p,origin):undefined
          if(point&&last){
            const span=nearby(last,point,kind,h)
            if(span){
              // Tile buffers may return a copy with the opposite winding.
              const a=key(span.a),b=key(span.b),id=a<b?a+':'+b:b+':'+a
              if(!spans.has(id))spans.set(id,span)
            }
          }
          last=point
        }
      }
    }
  }
  collect(extra)
  if(map.querySourceFeatures)for(const layer of ['barrier','transportation','landuse','landcover','park','natural']){
    if(budget<=0)break
    collect(map.querySourceFeatures(source,{sourceLayer:layer}))
  }
  if(!spans.size)return
  const terrain=map.getTerrain?.(),unit=origin.meterInMercatorCoordinateUnits()
  function ground(x:number,y:number){
    if(!terrain)return 0
    const point=new MercatorCoordinate(origin.x+x*unit,origin.y+y*unit)
    const z=map.queryTerrainElevation(point.toLngLat())
    return typeof z==='number'&&Number.isFinite(z)?z:0
  }
  const end=triangles.length+limit*stride
  for(const {a,b,kind,height} of [...spans.values()].sort((a,b)=>a.distance-b.distance)){
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)
    const count=Math.ceil(length/(terrain?12:24)),width=length/count,angle=Math.atan2(dy,dx)
    const depth=kind==='hedge'?.9:kind==='wall'?.42:.18
    let start=ground(...a)
    for(let i=0;i<count;i++){
      const cost=kind==='fence'?8+4*(1+Math.ceil(width/3)):18
      if(triangles.length+cost*stride>end)return
      const x=a[0]+dx*(i+.5)/count,y=a[1]+dy*(i+.5)/count
      const next=ground(a[0]+dx*(i+1)/count,a[1]+dy*(i+1)/count)
      // Interpolate across each short span. All points at a post share
      // its ground height, including the vertex used for the top rail.
      const base=terrain?(u:number,v:number)=>start+(next-start)*(.5+((u-x)*dx+(v-y)*dy)/(length*width)):undefined
      draw(landmarkMesh({x,y,width,depth,angle,height,seed:0},triangles,base),kind)
      start=next
    }
  }
}
