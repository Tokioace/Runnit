import type {Map as GLMap,MercatorCoordinate,ExpressionSpecification} from 'maplibre-gl'
import {mixParcel} from './mapArchitecture.ts'
import {stride} from './mapBlocks.ts'
import {localPoint,type XY} from './mapLandmarkFootprints.ts'

// Map tiles often only contain a land-cover polygon. A woodland is not
// evidence of any one trunk. A line tagged tree_row has no individual fixes.
export function isTreePoint(p:Record<string,unknown>,layer:string){
  const tags=[p.natural,p.class,p.subclass].map(v=>typeof v==='string'?v.trim().toLowerCase():'')
  if(tags.includes('tree_row')||tags.includes('forest')||tags.includes('wood'))return false
  return tags.includes('tree')||tags.includes('shrub')||((layer==='tree'||layer==='trees')&&tags.every(t=>!t))
}

export type MappedTree={at:XY;radius:number;tone:number;shrub?:boolean}
export function readTree(p:Record<string,unknown>,coordinates:number[],origin:MercatorCoordinate){
  const at=localPoint(coordinates,origin)
  if(!at||at[0]**2+at[1]**2>420**2)return
  // Only the crown varies. Never round, jitter or move the trunk.
  const hash=mixParcel(Math.imul(Math.round(coordinates[0]*1e7),73856093)^Math.round(coordinates[1]*1e7))
  const diameter=Number(String(p.diameter_crown??p.crown_diameter).replace(/\s*m$/,''))
  const shrub=[p.natural,p.subclass,p.class].includes('shrub')
  const radius=diameter>0&&Number.isFinite(diameter)?Math.min(shrub?3:11,diameter*.5):
    shrub?.67+(hash%38)*.017:2.35+(hash%38)*.071
  const tone=p.leaf_type==='needleleaved'?.84:p.leaf_type==='broadleaved'?.23:(hash>>>10)%97/100
  return {at,radius,tone,shrub}
}
export function mergeTrees(points:MappedTree[],surveyed:MappedTree[]){
  if(!surveyed.length)return points
  // Vector tiles quantise coordinates. Prefer the actual OSM node to its
  // tiled copy. Never merge neighbouring nodes within the same survey.
  const grid=new Map<number,MappedTree[]>()
  const cell=(x:number,y:number)=>x*4096+y
  for(const tree of surveyed){
    const {at}=tree
    const k=cell(Math.floor(at[0]),Math.floor(at[1]))
    if(!grid.has(k))grid.set(k,[])
    grid.get(k)!.push(tree)
  }
  function tiledCopy({at:[x,y],shrub}:MappedTree){
    for(let i=Math.floor(x-.4);i<=x+.4;i++)for(let j=Math.floor(y-.4);j<=y+.4;j++)
      if(grid.get(cell(i,j))?.some(({at:[u,v],shrub:s})=>s===shrub&&(x-u)**2+(y-v)**2<=.16))return true
    return false
  }
  return surveyed.concat(points.filter(p=>!tiledCopy(p)))
}
export function writeTrees(trees:MappedTree[],out:number[]){
  const dist=({at:[x,y]}:MappedTree)=>x*x+y*y
  const seen=new Set<string>()
  for(const tree of trees.sort((a,b)=>dist(a)-dist(b))){
    if(out.length>=stride*600)break
    const [x,y]=tree.at,key=x+'/'+y+'/'+Boolean(tree.shrub)
    if(seen.has(key))continue
    seen.add(key)
    out.push(x,y,tree.radius,tree.shrub?.34:1.01+tree.tone,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0)
  }
}

// Display the polygon itself, including holes, even if Liberty has no
// dedicated garden style. No inference from residential land or a POI.
export function installGreenAreas(map:GLMap,source:string,before?:string){
  const available=(map.getSource(source) as {vectorLayerIds?:string[]}|undefined)?.vectorLayerIds
  for(const layer of ['landuse','landcover','park']){
    if(available&&!available.includes(layer))continue
    for(const group of ['garden','forest']){
      const id='runnit-'+group+'-'+layer
      if(map.getLayer(id))continue
      const garden=group==='garden'
      const values= garden?['garden','allotments','community_garden']:['wood','forest']
      map.addLayer({id,type:'fill',source,'source-layer':layer,minzoom:14,
        filter:['all',['==',['geometry-type'],'Polygon'],['any',
          ...['class','subclass','landuse','leisure','natural'].map(field=>
            ['in',['get',field],['literal',values]] as ExpressionSpecification)]],
        paint:{'fill-color':garden?'#99ee46':'#078566','fill-opacity':garden?.82:.61,
          'fill-outline-color':garden?'#d6ff86':'#16b794'}},before)
    }
  }
}
