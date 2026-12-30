import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {yardSurvey} from './qa-city-blocks.mjs'

// Offsets in metres east/north from the GPS fix in street-qa-district.
const views=[
  ['centre',0,8,16.78,51,-151],
  ['station',-373,231,16.7,51,-11],
  ['clinic',-512,230,17.05,50,24],
  ['castle',-186,-116,17.45,51,-24],
  ['stadium',360,15,16.22,48,-11],
  ['church',-43,6,17.75,54,-146],
  ['homes',-343,10,17.05,54,-22],
  ['houses',-302,65,17.65,53,21],
  ['market',42,10,17.45,51,-19],
  ['campus',378,429,15.9,43,-8],
  ['track',322,414,16.5,43,-8],
  ['school',490,420,16.65,53,-10],
  ['pool',373,-239,16.12,47,-7]
]

export async function cityViews(page,out){
  const yards=process.argv.includes('--details')
  let queries=0
  if(yards)await page.route('https://overpass-api.de/api/interpreter',route=>{
    ++queries
    const request=route.request()
    assert.equal(request.method(),'POST')
    assert.match(new URLSearchParams(request.postData()).get('data'),/bbox:48\.7535,10\.2235,48\.7665,10\.2365/)
    return route.fulfill({json:yardSurvey()})
  })
  const probe=await page.locator('.map-weather-switch').evaluateHandle(button=>{
    const key=Object.keys(button).find(k=>k.startsWith('__reactFiber$'))
    for(let node=button[key];node;node=node.return){
      const map=node.memoizedProps?.map
      if(!map?.queryTerrainElevation || map.getCanvas()!==document.querySelector('.runnit-gl-canvas canvas.maplibregl-canvas'))continue
      const gl=map.getCanvas().getContext('webgl2')
      if(!gl)throw Error('Missing WebGL2 map context')
      const original={center:map.getCenter(),zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()}
      const draw=gl.drawArraysInstanced,descriptor=Object.getOwnPropertyDescriptor(gl,'drawArraysInstanced')
      const state={map,errors:[],draws:0,instances:0,crowns:0,counting:false,ready:false}
      const listener=e=>state.errors.push(e.error?.message??'Map error')
      gl.drawArraysInstanced=function(mode,start,count,instances){
        const result=draw.call(this,mode,start,count,instances)
        if(state.counting && instances>0 && (mode===this.TRIANGLES&&count===3||mode===this.TRIANGLE_STRIP)){
          const program=this.getParameter(this.CURRENT_PROGRAM)
          const pass=program && this.getUniformLocation(program,'pass')
          if(pass && this.getUniform(program,pass)===3)state.trees=instances
          if(pass && this.getUniform(program,pass)===4)state.crowns=instances
          if(pass && this.getUniform(program,pass)===5){
            state.draws++
            state.instances=instances
          }
        }
        return result
      }
      map.on('error',listener)
      state.cleanup=()=>{
        map.off('error',listener)
        if(descriptor)Object.defineProperty(gl,'drawArraysInstanced',descriptor)
        else delete gl.drawArraysInstanced
        map.jumpTo(original)
      }
      return state
    }
    throw Error('Cannot inspect the existing MapClimate map')
  })
  try{
    // Let the user gesture release GPS following before moving the camera.
    await page.mouse.move(128,321)
    await page.mouse.down()
    await page.mouse.move(78,321,{steps:9})
    await page.waitForTimeout(300)
    await page.mouse.up()
    const limit=process.argv.includes('--short-places')?2:process.argv.includes('--full-places')?views.length:5
    const cameras=yards?[['before',-302,65,17.92,51,-11],['yards',-302,65,17.92,51,-11],['lane',-305,61,18.42,54,23],['off',-302,65,17.92,51,-11]]:views.slice(0,limit)
    let before
    for(const [name,x,y,zoom,pitch,bearing] of cameras){
      const center=[10.237+x/(111195*Math.cos(48.761*Math.PI/180)),48.761+y/111195]
      if(name==='yards'){
        assert.equal(queries,0)
        await page.locator('.map-weather-switch').tap()
        await page.getByRole('button',{name:'Stadtdetails einschalten'}).click()
        await page.waitForFunction(s=>s.map.getLayer('runnit-osm-garden')!=null,probe,{timeout:25000})
      }
      if(name==='off'){
        assert.equal(queries,1)
        const tags=await probe.evaluate(({map})=>map.querySourceFeatures('runnit-osm-details')
          .flatMap(f=>Object.values(f.properties)))
        for(const tag of ['garage','hedge','fence','garden','alley','tree','shrub'])assert.ok(tags.includes(tag),tag)
        await page.locator('.map-weather-switch').tap()
        await page.getByRole('button',{name:'Stadtdetails ausschalten'}).click()
        await page.waitForFunction(s=>!s.map.querySourceFeatures('runnit-osm-details').length,probe)
      }
      await probe.evaluate((s,camera)=>{
        s.ready=false
        s.map.jumpTo(camera)
        // Skyline refreshes its buffers on idle. Only observe the next frame.
        s.map.once('idle',()=>{
          s.draws=s.instances=s.crowns=s.trees=0
          s.counting=true
          s.map.once('idle',()=>{s.counting=false;s.ready=true})
          s.map.triggerRepaint()
        })
      },{center,zoom,pitch,bearing})
      await page.waitForFunction(s=>s.ready,probe,{timeout:45000,polling:150})
      const metrics=await probe.evaluate((s,target)=>({
        draws:s.draws,triangleInstances:s.instances,crowns:s.crowns,trees:s.trees,errors:s.errors,
        offset:s.map.getCenter().distanceTo({lng:target[0],lat:target[1]}),
        zoom:s.map.getZoom(),pitch:s.map.getPitch(),bearing:s.map.getBearing()
      }),center)
      console.log('City view',name,metrics)
      assert.deepEqual(metrics.errors,[])
      if(name==='before')before=metrics
      if(name==='yards'){
        assert.ok(metrics.trees>before.trees)
        assert.ok(metrics.triangleInstances>before.triangleInstances)
      }
      if(name==='off'){
        assert.equal(metrics.trees,before.trees)
        assert.equal(metrics.triangleInstances,before.triangleInstances)
        assert.equal(queries,1)
      }
      assert.ok(metrics.offset<2 && Math.abs(metrics.zoom-zoom)<0.01 && Math.abs(metrics.pitch-pitch)<0.1 &&
        Math.abs(metrics.bearing-bearing)<0.1,'Camera moved away from '+name)
      await page.screenshot({path:resolve(out,'city-'+name+'.jpg'),quality:96})
      assert.equal(await page.locator('.runnit-map-alerts:visible').count(),0)
      if(['homes','houses','centre','church'].includes(name))
        assert.ok(metrics.crowns>0,'Missing glass crowns in '+name)
      if(!['homes','houses','before'].includes(name))
        assert.ok(metrics.triangleInstances>0,'Missing landmark triangle draw in '+name)
    }
  }finally{
    await probe.evaluate(s=>s.cleanup())
    await probe.dispose()
  }
}
