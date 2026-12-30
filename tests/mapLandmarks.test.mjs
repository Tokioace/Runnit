import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {cityLot,stride} from '../src/lib/mapBlocks.ts'
import {tileFootprints} from '../src/lib/mapTileFootprints.ts'
import {cityLandmarks} from '../src/lib/mapLandmarks.ts'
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

test('woodland follows the source polygon, leaving clearings and buildings empty',()=>{
  const layers={landcover:[area(5,'wood',rect(-90,-90,180,180),rect(-30,-30,60,60).reverse())]}
  const cabin=cityLot([rect(40,40,25,25)],origin)
  const trees=[],again=[]
  scene(layers,[cabin],trees)
  scene(layers,[cabin],again)
  assert.deepEqual(trees,again)
  assert.ok(trees.length>90*stride)
  for(let i=0;i<trees.length;i+=stride){
    const [x,y]=trees.slice(i,i+2)
    assert.ok(Math.max(Math.abs(x),Math.abs(y))>30)
    assert.ok(!(x>=40&&x<=65&&y>=40&&y<=65))
  }
})

test('clipped river edges do not plant floating trees, island and bank roots survive',()=>{
  const tree=(x,y)=>[x,y,3,.9,...Array(16).fill(0)]
  const layers={water:[area(7,'river',rect(-40,-80,80,160),rect(-9,-12,18,24).reverse())]}
  const trees=[...tree(-28,0),...tree(0,0),...tree(26,0),...tree(44,0),...tree(54,0)]
  scene(layers,[cityLot([rect(50,-10,12,20)],origin)],trees)
  assert.deepEqual(trees,[...tree(0,0),...tree(44,0)])
})

test('a sports site and an identical untyped building make a single stadium',()=>{
  const stadium=rect(-90,-60,180,120)
  const {regular,triangles}=scene({landuse:[area(7,'stadium',stadium)]},[cityLot([stadium],origin)])
  assert.equal(regular.length,0)
  assert.ok(triangles.length>2000*stride)
})
