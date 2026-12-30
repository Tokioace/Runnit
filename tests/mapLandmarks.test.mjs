import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {cityLot,stride} from '../src/lib/mapBlocks.ts'
import {tileFootprints} from '../src/lib/mapTileFootprints.ts'
import {cityLandmarks} from '../src/lib/mapLandmarks.ts'
import {paintDetails,mapDetails} from '../src/lib/mapDetailLayers.ts'
import {fitLandmark} from '../src/lib/mapLandmarkFootprints.ts'

const origin=MercatorCoordinate.fromLngLat([10.237,48.761]),unit=origin.meterInMercatorCoordinateUnits()
const xy=(x,y)=>new MercatorCoordinate(origin.x+x*unit,origin.y+y*unit).toLngLat().toArray()
const rect=(x,y,w,d)=>[[x,y],[x+w,y],[x+w,y+d],[x,y+d],[x,y]].map(([u,v])=>xy(u,v))
const area=(id,kind,...coordinates)=>({id,properties:{class:kind},geometry:{type:'Polygon',coordinates}})
const poi=(x,y,kind,subclass)=>({properties:{class:kind,subclass},geometry:{type:'Point',coordinates:xy(x,y)}})
const scene=(layers,sites=[],trees=[],extra={})=>cityLandmarks({
  querySourceFeatures:(source,{sourceLayer})=>{assert.equal(source,'tiles');return layers[sourceLayer]??[]},
  ...extra
},'tiles',origin,sites,trees)

test('a church split across buffered tiles is one landmark, neighbouring houses never merge',()=>{
  const a=area(15,'building',rect(-23,-10,32,20))
  const b=area(15,'building',rect(3,-10,20,20))
  const c=area(16,'building',rect(23,-10,13,20))
  const pieces=tileFootprints([a,b,c])
  assert.equal(pieces.length,2)
  const lots=pieces.map(p=>cityLot(p.polygon,origin))
  assert.ok(Math.abs(lots[0].width-46)<.01)
  assert.equal(lots[0].rings[0].length,4)
  const result=scene({poi:[poi(-13,0,'place_of_worship','christian')]},lots)
  assert.deepEqual(result.regular,[lots[1]])
  assert.ok(result.triangles.length>200*stride)
  assert.equal(tileFootprints([a,{...b,id:undefined}]).length,2)
  assert.equal(tileFootprints([a,area(15,'building',rect(14,15,7,5))]).length,2)
})

test('one continuous block stays one roof when four buffered tiles each repeat a corner',()=>{
  const big=area(17,'building',rect(0,0,45,17))
  const slice=area(17,'building',rect(0,0,14,17))
  const band=area(17,'building',rect(0,0,45,3))
  const corner=area(17,'building',rect(0,0,14,3).reverse())
  const sequence=[big,slice,band,corner]
  for(const order of [sequence,sequence.toReversed(),[slice,big,corner,band],[band,corner,big,slice]]){
    const pieces=tileFootprints(order)
    assert.equal(pieces.length,1)
    assert.deepEqual(pieces[0].polygon,big.geometry.coordinates)
    assert.equal(cityLot(pieces[0].polygon,origin).seed,cityLot(big.geometry.coordinates,origin).seed)
  }
})

test('a rounded tile cut can be discarded only when it reproduces the actual outer wall',()=>{
  const shape=points=>area(19,'building',points.map(([x,y])=>xy(x,y)))
  const full=shape([[0,0],[12,0],[17,10],[5,10],[0,0]])
  const cut=shape([[0,0],[12,0],[13.97,4],[2.03,4],[0,0]])
  const other=shape([[0,0],[12,0],[11,4],[4,4],[0,0]])
  const interior=area(19,'building',rect(6,5,4,3))
  const yard=area(19,'building',full.geometry.coordinates[0],rect(6,5,4,3).reverse())
  assert.deepEqual(tileFootprints([cut,full]).map(p=>p.polygon),[full.geometry.coordinates])
  for(const fragment of [other,interior,{...cut,id:333},{...cut,id:undefined}])
    assert.equal(tileFootprints([fragment,full]).length,2)
  assert.equal(tileFootprints([interior,yard]).length,2)
  assert.equal(tileFootprints([full,area(19,'building',rect(18,0,5,8))]).length,2)
})

test('a shallow cut can round along its seam but cannot move the real wall',()=>{
  const shape=points=>area(99,'building',points.map(([x,y])=>xy(x,y)))
  const full=shape([[0,0],[12,0],[30,4],[18,4],[0,0]])
  const cut=shape([[0,0],[12,0],[21.29,2],[8.71,2],[0,0]])
  const wrong=shape([[0,0],[12,0],[22.8,2],[8.71,2],[0,0]])
  const repeated=shape([[0,0],[12,0],[12,0],[21,2],[9,2],[0,0]])
  for(const copy of [cut,repeated])
    assert.deepEqual(tileFootprints([copy,full]).map(p=>p.polygon),[full.geometry.coordinates])
  assert.equal(tileFootprints([wrong,full]).length,2)
})

test('roof design follows the feature through slightly different zoom grids and ring rotations',()=>{
  const shape=rect(1,2,12,17),ring=rect(.948,2,12,17)
  const rotated=ring.slice(2).concat(ring.slice(1,3))
  for(const id of [864,'house/864',4294968160]){
    const first=cityLot([shape],origin,id),second=cityLot([rotated],origin,id)
    assert.equal(first.seed,second.seed)
    assert.equal(first.design,second.design)
    assert.notDeepEqual(first.centre,second.centre)
  }
  assert.notEqual(cityLot([shape],origin,864).seed,cityLot([shape],origin,4294968160).seed)
  assert.notEqual(cityLot([shape],origin,864).seed,cityLot([shape],origin,'house/864').seed)
  assert.equal(cityLot([shape],origin,0).seed,cityLot([shape],origin).seed)
  assert.notEqual(cityLot([shape],origin).seed,cityLot([rect(14,2,12,17)],origin).seed)
})

test('a courtyard contains neither a snapped church nor a civic wing',()=>{
  const lot=cityLot([rect(-20,-20,40,40),rect(-11,-11,22,22).reverse()],origin)
  const {triangles,regular}=scene({poi:[poi(0,0,'place_of_worship','christian')]},[lot])
  assert.equal(triangles.length,0)
  assert.deepEqual(regular,[lot])
  const frame=fitLandmark(lot)
  assert.ok(!frame||Math.hypot(frame.x,frame.y)>11)
})

test('housing land use preserves an explicit shop and a mapped civic destination',()=>{
  const lots=[0,20,40].map(x=>cityLot([rect(x,0,14,12)],origin))
  lots[1].zoningFallback=false
  const {regular,triangles}=scene({landuse:[area(7,'residential',rect(-5,-5,67,22))],
    poi:[poi(45,5,'town_hall','townhall')]},lots)
  assert.equal(regular[0].residence,1)
  assert.equal(regular[1],lots[1])
  assert.equal(regular.length,2)
  assert.ok(triangles.length>0)
})

test('stadium, nested pitch and track use one mesh and a separate tennis court survives',()=>{
  const stadium=area(12,'stadium',rect(-90,-60,180,120))
  const field=area(13,'pitch',rect(-55,-35,110,70))
  const track=area(14,'track',rect(-79,-40,158,80))
  const court=area(15,'pitch',rect(105,0,28,12))
  const count=scene({landuse:[stadium]}).triangles.length
  assert.ok(count>0)
  assert.equal(scene({landuse:[stadium,track,field]}).triangles.length,count)
  const extra=scene({landuse:[field,stadium,track,court],poi:[poi(109,5,'pitch','tennis')]})
  assert.equal(extra.triangles.length,count+scene({landuse:[area(15,'pitch',rect(105,0,28,12))],poi:[poi(109,5,'pitch','tennis')]}).triangles.length)
  assert.ok(extra.triangles.length>count)
})

test('woodland and gardens only supply shapes, never individual tree positions',()=>{
  const layers={landcover:[area(5,'wood',rect(-90,-90,180,180),rect(-30,-30,60,60).reverse())],
    landuse:[area(4,'garden',rect(-14,-14,28,28))],poi:[poi(4,4,'tree_row')]}
  const trees=[]
  scene(layers,[],trees)
  assert.deepEqual(trees,[])
  layers.poi.push(poi(41,32,'natural','tree'),poi(41,32,'tree'))
  scene(layers,[],trees)
  assert.equal(trees.length,stride)
  assert.ok(Math.hypot(trees[0]-41,trees[1]-32)<.00001)
})

test('river and building conflicts are skipped, island and bank roots keep their surveyed locations',()=>{
  const layers={water:[area(7,'river',rect(-40,-80,80,160),rect(-9,-12,18,24).reverse())],
    poi:[-28,0,26,44,54].map(x=>poi(x,0,'tree'))}
  const trees=[]
  scene(layers,[cityLot([rect(50,-10,12,20)],origin)],trees)
  assert.equal(trees.length,2*stride)
  assert.ok(Math.abs(trees[0])<.00001&&Math.abs(trees[stride]-44)<.00001)
})

test('a sports site and an identical untyped building make a single stadium',()=>{
  const stadium=rect(-90,-60,180,120)
  const {regular,triangles}=scene({landuse:[area(7,'stadium',stadium)]},[cityLot([stadium],origin)])
  assert.equal(regular.length,0)
  assert.ok(triangles.length>2000*stride)
})

test('survey garages respect attached walls, courtyards, occupied corners and tile copies',()=>{
  const garage=(x,y)=>({...area(1,'building',rect(x,y,6,4)),properties:{building:'garage'}})
  const map={getSource:()=>({setData(){}})}
  const lot=cityLot([rect(-12,-12,24,24),rect(-6,-5,12,10).reverse()],origin)
  function count(...features){
    paintDetails(map,features)
    const result=cityLandmarks(map,'tiles',origin,[lot],[])
    assert.deepEqual(result.regular,[lot])
    return result.triangles.length
  }
  const one=count(garage(12,5))
  assert.ok(one>0)
  assert.equal(count(garage(12,5),garage(12.1,5)),one)
  assert.equal(count(garage(12,5),garage(-3,-2)),2*one)
  assert.equal(count(garage(11,11)),0)
  assert.equal(count(garage(8,-10)),0)
  assert.equal(count(),0)
  assert.deepEqual(mapDetails(map),[])
})

test('a garage uses the surveyed corners in 3D without absorbing an adjoining lot',()=>{
  const map={getSource:()=>({setData(){}})}
  const ring=rect(10,4,6,4)
  const reversed=ring.slice(2).concat(ring.slice(1,3)).reverse()
  paintDetails(map,[{...area(1,'building',reversed),properties:{building:'garage'}}])
  const exact=cityLandmarks(map,'tiles',origin,[],[]).triangles
  assert.ok(exact.length>0)
  const tiled=cityLot([rect(10.21,3.83,5.91,4.2)],origin)
  const next=cityLot([rect(16.2,4,6,4)],origin)
  const tree=poi(10.24,3.91,'tree')
  paintDetails(map,[...mapDetails(map),tree])
  const trees=[]
  const result=cityLandmarks(map,'tiles',origin,[tiled,next],trees)
  assert.deepEqual(result.regular,[next])
  assert.equal(result.triangles[0],exact[0])
  assert.deepEqual(result.triangles,exact)
  assert.equal(trees.length,stride)
  // A contradictory copy would swallow a strip of the neighbouring lot.
  const conflict=cityLot([rect(4,4,6.14,4)],origin)
  const guarded=cityLandmarks(map,'tiles',origin,[tiled,conflict],[])
  assert.notEqual(guarded.triangles[0],exact[0])
  assert.deepEqual(guarded.regular,[conflict])
})

test('a mapped shrub beside a trunk does not count as a second copy of the tree',()=>{
  const map={getSource:()=>({setData(){}}),
    querySourceFeatures:(_,{sourceLayer})=>sourceLayer==='poi'?[poi(3,5,'tree')]:[]}
  paintDetails(map,[poi(3.24,5,'shrub')])
  const out=[]
  cityLandmarks(map,'tiles',origin,[],out)
  assert.equal(out.length,2*stride)
  assert.ok(Math.abs(out[0]-3)<.00001&&Math.abs(out[stride]-3.24)<.00001)
  assert.ok(out[3]>1&&out[stride+3]<1)
})

test('the surveyed trunk wins over its rounded tile copy without moving the next tree',()=>{
  const nodes=[poi(10,9,'tree'),poi(10.3,9,'tree')]
  const map={getSource:()=>({setData(){}}),
    querySourceFeatures:(_,{sourceLayer})=>sourceLayer==='poi'?[poi(9.87,9.07,'tree'),poi(15,9,'tree')]:[]}
  const out=[]
  paintDetails(map,nodes)
  cityLandmarks(map,'tiles',origin,[],out)
  assert.equal(out.length,3*stride)
  for(const [i,x] of [10,10.3,15].entries())assert.ok(Math.hypot(out[i*stride]-x,out[i*stride+1]-9)<.00001)
  paintDetails(map,[])
  const tiled=[]
  cityLandmarks(map,'tiles',origin,[],tiled)
  assert.equal(tiled.length,2*stride)
  assert.ok(Math.abs(tiled[0]-9.87)<.00001)
})
