import type {Geometry} from 'geojson'

type TileShape={id?:string|number;geometry:Geometry}
type Ring=number[][]
type Piece<T>={feature:T;polygon:Ring[]}
const tolerance=.000002
const near=(a:number[],b:number[])=>Math.abs(a[0]-b[0])<tolerance && Math.abs(a[1]-b[1])<tolerance

type Box=[number,number,number,number]
const range=(r:Ring,d:number)=>{
  const values=r.map(v=>v[d])
  return [Math.min(...values),Math.max(...values)] as const
}
const bounds=(ring:Ring):Box=>[...range(ring,0),...range(ring,1)]
const encloses=(a:Box,b:Box)=>a[0]<=b[0]&&a[1]>=b[1]&&a[2]<=b[2]&&a[3]>=b[3]

// At a tile corner one buffered slice can contain the entire footprint
// while the adjacent tiles return smaller copies. Reproduce the clipping
// and compare the entire boundary, not just bounding boxes or centroids.
function repeatedSlice(outer:Ring,part:Ring,box:Box){
  part=part.filter((p,i)=>!i||part[i-1][0]!==p[0]||part[i-1][1]!==p[1])
  const n=part.length-1
  if(n<3)return false
  const shared=new Set(outer.map(p=>p[0]+','+p[1]))
  if(!part.some(p=>shared.has(p[0]+','+p[1])))return false
  let path=outer.filter((p,i)=>!i||outer[i-1][0]!==p[0]||outer[i-1][1]!==p[1]).slice(0,-1)
  const cuts=new Map<number[],{axis:number;a:number[];b:number[]}>()
  for(let i=0;i<4;i++){
    const axis=i>>1,edge=box[i],sign=i%2?-1:1
    // A tile cut leaves a full edge. A single extremal vertex may only
    // be a rounded intersection on a sloping wall, not a second cut.
    if(!part.some((p,j)=>j>0&&p[axis]===edge&&part[j-1][axis]===edge))continue
    const clipped:Ring=[]
    const inside=(p:number[])=>sign*(p[axis]-edge)>=0
    let a=path[path.length-1]
    for(const b of path){
      if(inside(a)!==inside(b)&&a[axis]!==edge&&b[axis]!==edge){
        const t=(edge-a[axis])/(b[axis]-a[axis])
        const p=[edge,edge]
        p[1-axis]=a[1-axis]+t*(b[1-axis]-a[1-axis])
        cuts.set(p,{axis,a,b})
        clipped.push(p)
      }
      if(inside(b))clipped.push(b)
      a=b
    }
    if(clipped.length<3)return false
    path=clipped
  }
  if(path.length!==n)return false
  // Quantising a shallow wall amplifies error along the tile edge.
  // Only for computed intersections, measure across the wall as well.
  const matches=(p:number[],q:number[])=>{
    if(near(p,q))return true
    const cut=cuts.get(p)
    if(!cut)return false
    const {axis,a,b}=cut,k=1-axis
    if(p[axis]!==q[axis]||Math.abs(q[k]-p[k])>3*tolerance||(q[k]-a[k])*(q[k]-b[k])>0)return false
    const x=b[0]-a[0],y=b[1]-a[1]
    return Math.abs(x*(q[1]-a[1])-y*(q[0]-a[0]))<tolerance*Math.hypot(x,y)
  }
  const first=path.findIndex(p=>matches(p,part[0]))
  return first!==-1 && [1,-1].some(step=>path.every((_,i)=>matches(path[(first+i*step+n)%n],part[i])))
}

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
  const pa=bounds(p),qb=bounds(q)
  if(pa[0]>qb[1]+1e-10||qb[0]>pa[1]+1e-10||pa[2]>qb[3]+1e-10||qb[2]>pa[3]+1e-10)return
  if(encloses(pa,qb)&&repeatedSlice(p,q,qb))return a
  if(encloses(qb,pa)&&repeatedSlice(q,p,pa))return b
  for(const d of [0,1]){
    const l=pa[2*d],r=pa[2*d+1],u=qb[2*d],v=qb[2*d+1]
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

function mergePieces<T>(group:Piece<T>[]){
  if(group.length<2||group.length>16)return group
  // MapLibre may return the same tiles in reverse order after panning.
  // Sweep from the west, then north, before joining across the next strip.
  // Bound work even for malformed IDs shared by many unrelated parcels.
  if(group.length>2&&group.every(p=>p.polygon.length===1&&p.polygon[0].length<=1024)){
    const boxes=new Map(group.map(p=>[p,bounds(p.polygon[0])] as const))
    group.sort((p,q)=>{
      const a=boxes.get(p)!,b=boxes.get(q)!
      return a[0]-b[0]||b[3]-a[3]||a[1]-b[1]||b[2]-a[2]
    })
  }
  const pieces:Piece<T>[]=[]
  for(let {feature,polygon} of group){
    for(let i=pieces.length-1;i>=0;i--){
      const joined=stitch(polygon,pieces[i].polygon)
      if(!joined)continue
      pieces.splice(i,1)
      polygon=joined
      i=pieces.length
    }
    pieces.push({feature,polygon})
  }
  return pieces
}

export function tileFootprints<T extends TileShape>(hits:T[]){
  const groups=new Map<string|number,Piece<T>[]>(),single:Piece<T>[]=[]
  for(const feature of hits){
    const {geometry:g,id}=feature
    const polygons=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[]
    for(const polygon of polygons){
      if(!id||!polygon.length){single.push({feature,polygon});continue}
      const pieces=groups.get(id)??[]
      pieces.push({feature,polygon})
      groups.set(id,pieces)
    }
  }
  for(const group of groups.values())for(const piece of mergePieces(group))single.push(piece)
  return single
}
