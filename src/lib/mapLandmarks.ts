import {MercatorCoordinate,type Map as GLMap} from 'maplibre-gl'
import {cityLot,stride} from './mapBlocks.ts'
import {landmarkKind,type LandmarkKind} from './mapLandmarkKind.ts'
import {bounds,fitLandmark,inside,localPoint,overlapsLot,type Shape,type Site,type XY} from './mapLandmarkFootprints.ts'
import {landmarkMesh,type LandmarkFrame} from './mapLandmarkMesh.ts'
import {civicModel} from './mapCivicModels.ts'
import {sportsModel} from './mapSportsModels.ts'
import {homeModel} from './mapHomes.ts'
import {isTreePoint,readTree,writeTrees,mergeTrees,type MappedTree} from './mapVegetation.ts'
import {tileFootprints} from './mapTileFootprints.ts'
import {reserveLandmarkSpace} from './mapStreetNames.ts'
import {mapDetails} from './mapDetailLayers.ts'
import {mappedBoundaries} from './mapBoundaries.ts'

type Area=Shape & {kind:LandmarkKind;site?:Site}
type Mark={kind:LandmarkKind;at:XY}
const openSpace=new Set(['stadium','track','pitch','pool','tennis','soccer'])
const sports=new Set([...openSpace,'sports_hall'])
const home=(kind:LandmarkKind)=>kind==='residential'||kind==='house'||kind==='apartments'||kind==='terrace'
const size=(s:Site)=>s.width*s.depth
const distance=([x,y]:XY)=>x*x+y*y
const key=([x,y]:XY)=>Math.round(x*5)+'/'+Math.round(y*5)

// The point and land-use layers already travel with the building tile.
// Read them directly, including POIs hidden by label collision. Do not send
// another coordinate request, parse a street name or infer a church from size.
function context(map:GLMap,source:string,origin:MercatorCoordinate){
  const marks=new Map<string,Mark>()
  const areas=new Map<string,Area>()
  const water:Shape[]=[]
  const points:MappedTree[]=[]
  if(!map.querySourceFeatures)return {marks,areas,water,points}
  for(const layer of ['poi','landuse','landcover','water','park','natural','tree','trees']){
    const hits=map.querySourceFeatures(source,{sourceLayer:layer})
    const shapes=[]
    for(const feature of hits){
      const properties=feature.properties??{}
      if(points.length<5000&&isTreePoint(properties,layer)){
        const g=feature.geometry
        const coords=g.type==='Point'?[g.coordinates]:g.type==='MultiPoint'?g.coordinates:[]
        for(const c of coords){
          const tree=readTree(properties,c,origin)
          if(tree)points.push(tree)
          if(points.length>=5000)break
        }
        continue
      }
      const kind=landmarkKind(properties,layer)
      if(kind==='forest')continue // polygon rendered by the style
      if(!kind&&layer!=='water')continue
      const geometry=feature.geometry
      if(geometry.type==='Point'&&kind){
        const at=localPoint(geometry.coordinates,origin)
        if(at && distance(at)<850**2 && marks.size<600)marks.set(kind+key(at),{kind,at})
        continue
      }
      if(shapes.length<800)shapes.push(feature)
    }
    for(const {feature,polygon} of tileFootprints(shapes)){
      const kind=landmarkKind(feature.properties??{},layer)
      if(!polygon[0]?.length||polygon.length>96)continue
      const bank=layer==='water'&&!kind
      if(bank?water.length>=128:areas.size>=400)continue
      const large=bank||kind==='residential'
      const site=large?undefined:cityLot(polygon,origin,feature.id)
      if(!large&&!site)continue
      let rings=site?.rings
      if(!rings){
        const projected:XY[][]=[]
        let budget=10000
        for(const ring of polygon){
          if(ring.length<4 || (budget-=ring.length)<0)break
          const points=ring.map(p=>localPoint(p,origin))
          if(!points.every((p):p is XY=>!!p))break
          projected.push(points)
        }
        if(projected.length!==polygon.length)continue
        rings=projected
      }
      const shape=bounds(rings)
      const {left,right,top,bottom}=shape
      if(left>850||right< -850||top>850||bottom< -850)continue
      if(!kind)water.push(shape)
      else areas.set(kind+key([left,top])+key([right,bottom]),{...shape,kind,site})
    }
  }
  return {marks,areas,water,points}
}

function modelHeight(kind:LandmarkKind,width:number,height?:number){
  const limit=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(v,hi))
  switch(kind){
    case 'garage':return limit(height??width*.33,2.7,4.2)
    case 'stadium':return limit(width*.22,22,44)
    case 'track':case 'pitch':case 'pool':case 'soccer':case 'tennis':return 1.5
    case 'sports_hall':return limit(height??width*.24,10,16)
    case 'church':return limit(height&&height>15?height:width*.95,18,57)
    case 'chapel':return limit(width*.92,9,21)
    case 'monument':return limit(width*1.7,7,23)
    case 'townhall':case 'castle':return limit(height&&height>12?height:width*.65,16,34)
    default:return limit(height??width*.31,10,29)
  }
}

// Mesh base heights are sampled once per placement, never per GPU frame.
// Level floors above a sloping foundation. At zero height the walls touch
// the terrain. Horizontal sports markings follow the same sampled surface.
function ground(map:GLMap,origin:MercatorCoordinate,frame:LandmarkFrame,field:boolean){
  if(!map.getTerrain?.())return
  const unit=origin.meterInMercatorCoordinateUnits()
  const {x,y,width,depth,angle}=frame,c=Math.cos(angle),s=Math.sin(angle)
  const n=field?8:2,samples:number[]=[]
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const u=(i/n-.5)*width,v=(j/n-.5)*depth
    const ll=new MercatorCoordinate(origin.x+(x+c*u-s*v)*unit,origin.y+(y+s*u+c*v)*unit).toLngLat()
    const value=map.queryTerrainElevation(ll)
    samples.push(Number.isFinite(value)?value:0)
  }
  const level=Math.max(...samples)
  return (a:number,b:number,z:number)=>{
    if(z>0&&!field)return level
    const u=Math.min(n,Math.max(0,((c*(a-x)+s*(b-y))/width+.5)*n))
    const v=Math.min(n,Math.max(0,((c*(b-y)-s*(a-x))/depth+.5)*n))
    const i=Math.min(n-1,Math.floor(u)),j=Math.min(n-1,Math.floor(v)),offset=j*(n+1)+i
    const mix=(k:number)=>samples[k]*(1-u+i)+samples[k+1]*(u-i)
    return mix(offset)*(1-v+j)+mix(offset+n+1)*(v-j)
  }
}

// Prefer source corners to rounded tile vertices only if every wall
// corresponds, including closing edges. Never fill a courtyard this way.
function sameWalls(a:Shape,b:Shape){
  if(a.rings.length!==1||b.rings.length!==1)return false
  const p=a.rings[0],q=b.rings[0],n=p.length
  if(n!==q.length||n>160)return false
  const near=([x,y]:XY,[u,v]:XY)=>(x-u)**2+(y-v)**2<=.4**2
  const first=q.findIndex(v=>near(v,p[0]))
  return first!==-1&&[1,-1].some(step=>p.every((v,i)=>near(v,q[(first+step*i+n)%n])))
}

export function cityLandmarks(map:GLMap,source:string,origin:MercatorCoordinate,sites:Site[],trees:number[]){
  const {marks,areas,water,points}=context(map,source,origin)
  const surroundings=[...areas.values()]
  const lots=sites.map(site=>({...bounds(site.rings),site,kind:site.kind}))
  const extra=mapDetails(map)
  const surveyed:MappedTree[]=[]
  for(const {properties,geometry} of extra){
    if(!properties)continue
    if(geometry.type==='Point'&&isTreePoint(properties,'poi')){
      const tree=readTree(properties,geometry.coordinates,origin)
      if(tree)surveyed.push(tree)
    }
    if(geometry.type!=='Polygon'||!properties.building)continue
    const kind=landmarkKind(properties,'building')
    if(!kind)continue
    const site=cityLot(geometry.coordinates,origin)
    if(!site||distance(site.centre)>350**2)continue
    // Match only a compatible parcel. Proximity alone cannot promote a house.
    const shape=bounds(site.rings)
    const match=lots.find(l=>inside(l,...site.centre)&&inside(shape,...l.site.centre)&&
      inside(l,...l.site.centre)&&inside(shape,...site.centre))
    if(match){
      if((!match.kind||home(match.kind)||match.kind===kind)&&Math.abs(match.left-shape.left)<1.5&&
        Math.abs(match.right-shape.right)<1.5&&Math.abs(match.top-shape.top)<1.5&&
        Math.abs(match.bottom-shape.bottom)<1.5){
        match.kind=kind
        if(sites.includes(match.site)&&sameWalls(match,shape)&&
          !lots.some(other=>other!==match&&overlapsLot(other,shape))){
          Object.assign(match,shape,{site:{...site,sourceHeight:match.site.sourceHeight}})
        }
      }
    }else if(!lots.some(l=>overlapsLot(l,shape)||
      (inside(l,...site.centre)&&inside(shape,...site.centre))||
      (inside(shape,...l.site.centre)&&inside(l,...l.site.centre)))){
      lots.push({...shape,kind,site})
    }
  }
  const homes=surroundings.filter(a=>a.kind==='residential')
  const fields=surroundings.filter(a=>openSpace.has(a.kind))
  const occupied=[...water,...fields,...lots]
  writeTrees(mergeTrees(points,surveyed).filter(({at})=>!occupied.some(s=>inside(s,...at))),trees)
  const triangles:number[]=[]
  const destinations:{kind:LandmarkKind;site:Site;index?:number}[]=[]
  const matched=new Set<number>()
  // A POI in a courtyard is deliberately not snapped to the nearest wall.
  for(const {at,kind} of marks.values()){
    if(kind==='soccer'||kind==='tennis'){
      const field=surroundings.find(a=>a.kind==='pitch'&&inside(a,...at))
      if(field){field.kind=kind;continue}
    }
    const candidate=lots.filter(l=>inside(l,...at)).sort((a,b)=>size(a.site)-size(b.site))[0]
    if(candidate){
      if(!candidate.kind||home(candidate.kind))candidate.kind=kind
    }else if(kind==='monument'){
      const [x,y]=at
      const ring:XY[]=[[x-2,y-2],[x+2,y-2],[x+2,y+2],[x-2,y+2]]
      destinations.push({kind,site:{centre:at,width:4,depth:4,seed:1,convex:true,design:0,rings:[ring],height:8}})
    }
  }
  for(const a of surroundings){
    if(!a.site)continue
    if(openSpace.has(a.kind)){
      destinations.push({kind:a.kind,site:a.site})
    }else{
      // One campus can contain several unrelated utility buildings.
      const wings=lots.filter(l=>inside(a,...l.site.centre))
      if(wings.length===1&&!wings[0].kind)wings[0].kind=a.kind
    }
  }
  lots.forEach((lot,index)=>{
    const {site}=lot
    if(!lot.kind&&site.zoningFallback!==false&&homes.some(h=>inside(h,...site.centre))&&
        !fields.some(field=>inside(field,...site.centre)))lot.kind='residential'
    if(lot.kind&&!home(lot.kind))destinations.push({kind:lot.kind,site,index})
  })
  // Draw only one set of seating and lanes when the stadium contains a
  // separately mapped pitch and track. Keep adjacent practice fields.
  const venues:Shape[]=[]
  const reserved=[]
  const order=(kind:LandmarkKind)=>kind==='stadium'?0:kind==='track'?1:2
  destinations.sort((a,b)=>order(a.kind)-order(b.kind)||distance(a.site.centre)-distance(b.site.centre))
  for(const {kind,site,index} of destinations.slice(0,48)){
    if(triangles.length>=stride*15500)break
    if(openSpace.has(kind)&&venues.some(v=>inside(v,...site.centre))){
      if(index!==undefined)matched.add(index)
      continue
    }
    const frame=fitLandmark(site)
    if(!frame||frame.depth<2 || (kind==='stadium'&&frame.width<32))continue
    frame.height=modelHeight(kind,frame.width,site.sourceHeight)
    const base=ground(map,origin,frame,openSpace.has(kind))
    const model=landmarkMesh(frame,triangles,base)
    const before=triangles.length
    if(sports.has(kind))sportsModel(kind,model)
    else civicModel(kind,model)
    if(before===triangles.length)continue
    if(index!==undefined)matched.add(index)
    if(openSpace.has(kind))venues.push(bounds(site.rings))
    if(map.project&&['townhall','church','chapel','monument','castle','worship'].includes(kind)){
      const u=origin.meterInMercatorCoordinateUnits()
      const project=(x:number,y:number)=>map.project(new MercatorCoordinate(origin.x+x*u,origin.y+y*u).toLngLat())
      const {x,y}=project(frame.x,frame.y)
      const a=project(frame.x+1,frame.y),b=project(frame.x,frame.y+1)
      const unit=Math.hypot(a.x-x,b.x-x)
      const r=Math.min(90,unit*frame.width*.55)
      reserved.push({left:x-r,right:x+r,top:y-Math.min(95,frame.height*unit),bottom:y+unit*frame.depth*.22})
    }
  }
  reserveLandmarkSpace(map,reserved)
  if(map.querySourceFeatures&&map.getZoom)mappedBoundaries(map,source,origin,triangles,extra)
  const regular:Site[]=[]
  lots.forEach(({site,kind},i)=>{
    if(matched.has(i))return
    // Outside the detailed model budget the outline is enough. Never draw
    // a generic apartment tower on a garage or a small carport.
    if(kind==='garage')return
    // A venue can be tagged on both a leisure polygon and a matching
    // building. Do not cover it with a second generic tower. Independent
    // utility buildings and stands near its edge keep their own footprint.
    if(!kind && venues.some(v=>inside(v,...site.centre)&&
      Math.abs(v.left-lots[i].left)<2&&Math.abs(v.right-lots[i].right)<2&&
      Math.abs(v.top-lots[i].top)<2&&Math.abs(v.bottom-lots[i].bottom)<2))return
    if(kind&&home(kind)){
      regular.push(homeModel(site,kind))
    }else regular.push(site)
  })
  return {regular,triangles}
}
