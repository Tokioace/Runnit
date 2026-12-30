import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {cityLot,blockInstances,stride} from '../src/lib/mapBlocks.ts'
import {homeModel} from '../src/lib/mapHomes.ts'
import {districtPlan} from '../src/lib/mapArchitectureDistrict.ts'
import {buildings,buildingIndex} from '../src/lib/mapArchitecture.ts'

const origin=MercatorCoordinate.fromLngLat([10.237,48.761]),unit=origin.meterInMercatorCoordinateUnits()
const rect=(w,d)=>[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]]
function site(rings,sourceHeight,seed=75){
  const c=Math.cos(.76),s=Math.sin(.76)
  const polygon=rings.map(ring=>[...ring,ring[0]].map(([x,y])=>new MercatorCoordinate(
    origin.x+(81+c*x-s*y)*unit,origin.y+(29+s*x+c*y)*unit).toLngLat().toArray()))
  return {...cityLot(polygon,origin),sourceHeight,seed}
}

test('homes share the curved city geometry, preserve each footprint and keep a dedicated facade',()=>{
  const families=new Set()
  for(let seed=0;seed<64;seed++){
    const lot=site([[[-9,-5],[6,-4],[8,5],[-8,4]]],8.3,seed)
    const home=homeModel(lot,'house')
    assert.deepEqual(homeModel(lot,'house'),home)
    assert.equal(home.rings,lot.rings)
    assert.equal(home.sourceHeight,8.3)
    const [parcel]=districtPlan(origin).apply([home])
    assert.equal(parcel.height,home.height)
    assert.equal(parcel.design,home.design)
    const [name,,deck]=buildings[buildingIndex(home.design)]
    families.add(name)
    const {data,walls,roofs,crowns}=blockInstances([parcel])
    assert.ok(data.every(Number.isFinite)&&walls>0&&roofs>0)
    if(deck<1)assert.ok(crowns>0)
    for(let i=0;i<data.length;i+=stride)assert.equal(data[i+17]>>16,1)
  }
  assert.ok(families.size>=7)
})

test('apartment walls and roof surfaces do not bridge courtyards or rear passages',()=>{
  for(const [rings,area] of [
    [[rect(30,18),rect(22,10).reverse()],30*18-22*10],
    [[[[0,0],[24,0],[24,6],[9,6],[9,23],[0,23]]],24*6+9*17]
  ]){
    const lot=site(rings,23),model=homeModel(lot,'apartments')
    const {data,walls,roofs}=blockInstances([model])
    assert.equal(walls,rings.flat().length)
    let coverage=0
    for(let i=walls;i<walls+roofs;i++){
      const [x,y,a,b,c,d]=data.slice(i*stride+8,i*stride+14)
      coverage+=Math.abs((a-x)*(d-y)-(b-y)*(c-x))*.5
    }
    assert.ok(Math.abs(coverage-area)<.001)
  }
})

test('a row, a villa and a block carry different balcony and door layouts',()=>{
  const house=site([rect(11,10)],6)
  const block=site([rect(39,16)],6)
  for(const [lot,kind,variant] of [[house,'residential',1],[block,'residential',2],[block,'terrace',3]]){
    const home=homeModel(lot,kind)
    assert.equal(home.residence,variant)
    assert.equal(blockInstances([home]).data[17]>>16,variant)
  }
})
