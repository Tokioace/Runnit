import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {observeCoverage} from '../src/street/mapCoverage.ts'

test('a station is valid map data, never an extra permission to host a race',()=>{
  const centre={lng:10.237,lat:48.761},world=MercatorCoordinate.fromLngLat(centre)
  const events={},reports=[]
  const layers=[{id:'roads',type:'line',source:'openmaptiles'},
    {id:'runnit-tower-sites',type:'fill',source:'openmaptiles','source-layer':'building'},
    {id:'runnit-radar',type:'fill',source:'openmaptiles'}]
  let dx=0
  const map={
    on:(name,fn)=>{events[name]=fn},off:()=>{},getStyle:()=>({layers}),
    getCenter:()=>centre,getZoom:()=>17,getCanvas:()=>({clientWidth:390,clientHeight:780}),
    project:()=>({x:195,y:390}),isMoving:()=>false,
    queryRenderedFeatures:(_,{layers})=>{
      assert.ok(!layers.includes('runnit-radar'))
      if(!layers.includes('runnit-tower-sites'))return []
      return [{_z:17,_x:Math.floor(world.x*131072)+dx,_y:Math.floor(world.y*131072)}]
    }
  }
  const old=globalThis.window
  globalThis.window={setTimeout:()=>5,clearTimeout(){}}
  try{
    const coverage=observeCoverage(map,on=>reports.push(on))
    coverage.setup()
    events.idle()
    assert.deepEqual(reports,[true])
    assert.equal(coverage.covers(centre),false)
    dx=1
    events.moveend()
    events.idle()
    assert.deepEqual(reports,[true,false])
    coverage.dispose()
  }finally{
    if(old===undefined)delete globalThis.window
    else globalThis.window=old
  }
})
