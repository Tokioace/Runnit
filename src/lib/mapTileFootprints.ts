import type {Geometry} from 'geojson'

type TileShape={id?:string|number;geometry:Geometry}
type Ring=number[][]
type Piece<T>={feature:T;polygon:Ring[]}
const tolerance=.000002
const near=(a:number[],b:number[])=>Math.abs(a[0]-b[0])<tolerance && Math.abs(a[1]-b[1])<tolerance

// MapLibre slices a source building again beyond the source's maxzoom.
// Buffered slices overlap. Keep the outside arc from each slice, cutting
// halfway across the shared strip. Decline ambiguous or multiple crossings.
function arc(ring:Ring,axis:number,edge:number,sign:number){
  const n=ring.length-1,other=1-axis
  const side=(a:number[])=>sign*(a[axis]-edge)>0
  const first=ring.findIndex(a=>!side(a))
  if(first<0)return
  const path:Ring=[]
  let crossings=0
  for(let i=first;i<first+n;i++){
    const a=ring[i%n],b=ring[(i+1)%n]
    if(side(a)!==side(b)){
      if(++crossings>2)return
      const t=(edge-a[axis])/(b[axis]-a[axis])
      const p=[edge,edge]
      p[other]=a[other]+t*(b[other]-a[other])
      path.push(p)
    }
    if(side(b))path.push(b)
  }
  if(crossings===2)return path
}

function stitch(a:Ring[],b:Ring[]){
  if(a.length!==1||b.length!==1||a[0].length+b[0].length>1024)return
  const p=a[0],q=b[0]
  if(p.length<4||q.length<4)return
  const range=(r:Ring,d:number)=>{
    const values=r.map(v=>v[d])
    return [Math.min(...values),Math.max(...values)]
  }
  for(const d of [0,1]){
    const [l,r]=range(p,d),[u,v]=range(q,d)
    if(Math.max(l,u)>Math.min(r,v)+1e-10)return
  }
  for(const d of [0,1]){
    const [l,r]=range(p,d),[u,v]=range(q,d)
    if((l-u)*(r-v)<=0)continue
    const cut=(Math.max(l,u)+Math.min(r,v))*.5
    const left=arc(l<u?p:q,d,cut,-1),right=arc(l<u?q:p,d,cut,1)
    if(!left||!right)continue
    if(near(left[0],right[0]))right.reverse()
    if(!near(left[0],right[right.length-1])||!near(left[left.length-1],right[0]))continue
    const simple:Ring=[]
    const join=(one:Ring,two:Ring)=>{
      simple.push(...one.slice(1,-1))
      // Remove artificial vertices from a straight wall. Otherwise the
      // centre, seed and facade change when the camera crosses a seam.
      const [x,y]=one[one.length-2],[s,t]=one[one.length-1],[f,g]=two[1]
      if(Math.abs((s-x)*(g-y)-(t-y)*(f-x))>tolerance*Math.hypot(f-x,g-y))simple.push([s,t])
    }
    join(left,right)
    join(right,left)
    if(simple.length>=3)return [[...simple,simple[0]]]
  }
}

export function tileFootprints<T extends TileShape>(hits:T[]){
  const groups=new Map<string|number,Piece<T>[]>(),single:Piece<T>[]=[]
  for(const feature of hits){
    const {geometry:g,id}=feature
    const polygons=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[]
    for(let polygon of polygons){
      if(id==null||id===0||!polygon.length){single.push({feature,polygon});continue}
      const pieces=groups.get(id)??[]
      if(pieces.length<16){
        for(let i=pieces.length-1;i>=0;i--){
          const joined=stitch(polygon,pieces[i].polygon)
          if(!joined)continue
          pieces.splice(i,1)
          polygon=joined
          i=pieces.length
        }
      }
      pieces.push({feature,polygon})
      groups.set(id,pieces)
    }
  }
  return single.concat(...groups.values())
}
