import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {GeoJSONVT} from '@maplibre/geojson-vt'
import {MercatorCoordinate} from 'maplibre-gl'
import {tileFootprints} from '../src/lib/mapTileFootprints.ts'
import {cityLot} from '../src/lib/mapBlocks.ts'

// Each building in this particular extract comes from one closed way.
// Check every source ID and count ambiguous cuts rather than fusing on ID alone.
function checkTileCuts(features){
  const index=new GeoJSONVT({type:'FeatureCollection',features},{maxZoom:16})
  const z=2**16
  const origin=MercatorCoordinate.fromLngLat([7.4228138,43.7307486])
  const x0=Math.floor(origin.x*z),y0=Math.floor(origin.y*z),parts=[]
  for(let x=x0-8;x<x0+7;x++)for(let y=y0-7;y<y0+7;y++){
    for(const f of index.getTile(16,x,y)?.features??[]){
      const coordinates=f.geometry.map(ring=>ring.map(([u,v])=>
        new MercatorCoordinate((x+u/4096)/z,(y+v/4096)/z).toLngLat().toArray()))
      parts.push({id:f.id,geometry:{type:'Polygon',coordinates}})
    }
  }
  const ids=new Set(features.map(f=>f.id))
  const repeated=arr=>{
    const seen=new Set(),dupes=new Set()
    for(const {id} of arr){
      if(seen.has(id))dupes.add(id)
      seen.add(id)
    }
    assert.deepEqual(seen,ids)
    return dupes
  }
  const withCuts=repeated(parts)
  assert.deepEqual([ids.size,parts.length,withCuts.size],[962,1170,179])
  const count=arr=>repeated(tileFootprints(arr).map(row=>row.feature))
  const unresolved=count(parts)
  console.log(ids.size,'buildings',parts.length,'fragments',withCuts.size,'repeated IDs',unresolved.size,'unresolved')
  assert.deepEqual(count(parts.toReversed()),unresolved)
  assert.equal(unresolved.has(864),false)
  assert.ok(unresolved.size<=9)
}

// Different zoom levels quantise vertices separately and the first vertex
// and winding may change. Check each consecutive wall against the source.
function sameOutline(actual,source){
  assert.equal(actual.length,source.length)
  assert.deepEqual(actual[0],actual.at(-1))
  const n=actual.length-1
  const close=([x,y],[a,b])=>Math.abs(x-a)<.0000015&&Math.abs(y-b)<.0000015
  const start=source.findIndex(p=>close(actual[0],p))
  assert.ok(start>=0&&[1,-1].some(step=>actual.every((p,i)=>close(p,source[(start+step*i+n)%n]))))
}

// The GPS fixes are actual vertices of named ways in the pinned
// extract. Neither the device location nor a remote provider is used.
export function monacoFixture(){
  const file=process.env.RUNNIT_QA_MONACO
  assert.ok(file,'Set RUNNIT_QA_MONACO to the local Monaco XML gzip fixture')
  const {layers,elements}=JSON.parse(execFileSync('python3',[fileURLToPath(new URL('./qa-monaco.py',import.meta.url)),file],
    {encoding:'utf8',maxBuffer:4*1024*1024}))
  const corner=process.argv.includes('--corner')
  const [longitude,latitude,road,required,bearing]=corner?
    [7.4214636,43.7316276,'Rampe Major','steps',-14]:process.argv.includes('--old-town')?
    [7.4228138,43.7307486,'Rue Émile de Loth','church',145]:process.argv.includes('--stairs')?
    [7.4164067,43.7339088,'Chemin des Révoires','steps',-21]:
    [7.4134984,43.7322026,'Boulevard du Jardin Exotique','tree',-15]
  assert.ok(layers.transportation_name.some(f=>f.properties.name===road&&
    f.geometry.coordinates.some(([x,y])=>x===longitude&&y===latitude)))
  const center={longitude,latitude,accuracy:3}
  // ID 864 belongs only to the fixture. The original source feature has
  // one outer ring and is repeated in four neighbouring buffered tiles.
  const original=layers.building.find(f=>f.id===864).geometry.coordinates
  const origin=MercatorCoordinate.fromLngLat([longitude,latitude])
  if(corner){
    assert.deepEqual(original[0][0],[7.4208461,43.7315536])
    checkTileCuts(layers.building)
  }
  async function check(page,capture){
    let queries=0
    let fixes=[]
    let footprint
    await page.route('https://overpass-api.de/api/interpreter',route=>{
      const req=route.request()
      assert.equal(req.method(),'POST')
      ++queries
      const query=new URLSearchParams(req.postData()).get('data')
      const box=query.match(/\[bbox:([^\]]+)\]/)[1].split(',').map(Number)
      const x=Number(longitude.toFixed(2))
      assert.deepEqual(box,[43.7235,x-.0065,43.7365,x+.0065].map(n=>+n.toFixed(4)))
      const [s,w,n,e]=box
      const inside=({lat,lon})=>lat>=s&&lat<=n&&lon>=w&&lon<=e
      const rows=elements.filter(el=>el.type==='node'?inside(el):el.geometry.some(inside))
      fixes=rows.filter(el=>el.type==='node').map(el=>[el.lon,el.lat])
      return route.fulfill({json:{elements:rows}})
    })
    const button=page.locator('.map-weather-switch')
    const map=await button.evaluateHandle(el=>{
      const k=Object.keys(el).find(k=>k.startsWith('__reactFiber$'))
      for(let node=el[k];node;node=node.return){
        const m=node.memoizedProps?.map
        if(m?.getCanvas&&m.getCanvas()===document.querySelector('.runnit-gl-canvas canvas.maplibregl-canvas'))return m
      }
      throw Error('Map not found')
    })
    try{
      const look=async(zoom,pitch,name,offset=0)=>{
        await map.evaluate((m,camera)=>new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('Map never became idle')),35000)
          m.once('idle',()=>{clearTimeout(timer);resolve(true)})
          m.jumpTo(camera)
          m.triggerRepaint()
        }),{zoom,pitch,bearing,center:[longitude+offset,latitude]})
        await page.waitForTimeout(700)
        if(corner){
          const x=await map.evaluate(m=>m.getCenter().lng)
          assert.ok(Math.abs(x-longitude-offset)<.000001,'GPS moved the test camera')
        }
        await capture(name)
        const stats=await map.evaluate(m=>{
          const names=[...document.querySelectorAll('.runnit-street-names span')].map(n=>n.textContent)
          const visible=id=>m.getLayer(id)?m.queryRenderedFeatures(undefined,{layers:[id]}).length:0
          return {names,trees:visible('runnit-osm-trees'),stairs:visible('runnit-osm-lane-steps')}
        })
        console.log(name,JSON.stringify(stats))
        if(corner&&pitch){
          const parts=await map.evaluate(m=>m.queryRenderedFeatures(undefined,{layers:['runnit-tower-sites']})
            .filter(f=>f.id===864).map(f=>({id:f.id,geometry:f.geometry})))
          const shapes=tileFootprints(parts)
          console.log(name,parts.length,'source fragments',shapes.length,'footprints')
          assert.ok(parts.length>=2)
          assert.equal(shapes.length,1)
          const current=shapes[0].polygon
          assert.equal(current.length,1)
          sameOutline(current[0],original[0])
          if(footprint&&name!=='close')assert.deepEqual(current,footprint)
          assert.equal(cityLot(current,origin,shapes[0].feature.id).seed,cityLot(original,origin,864).seed)
          footprint=current
        }
        const labelView=required==='church'?'plan':'close'
        if(name===labelView)assert.ok(stats.names.includes(road),'Missing street label '+road)
        assert.equal(new Set(stats.names).size,stats.names.length)
        if(pitch)assert.equal(stats.trees,0)
        if(name==='plan'&&required==='tree')assert.ok(stats.trees>0)
        if(name==='plan'&&required==='steps')assert.ok(stats.stairs>0)
        if(name==='streets'||name==='plan'){
          const positions=await map.evaluate(async m=>{
            const data=await m.getSource('runnit-osm-details').getData()
            return data.features.filter(f=>f.geometry.type==='Point').map(f=>f.geometry.coordinates)
          })
          assert.deepEqual(positions,fixes)
          console.log(name,positions.length,'tree positions matched before tile quantisation')
        }
      }
      await look(17.65,50,'original')
      assert.equal(queries,0)
      await button.tap()
      await page.getByRole('button',{name:'Stadtdetails einschalten'}).click()
      await page.waitForFunction(({map,required})=>{
        const id='runnit-osm-details'
        return map.getSource(id)&&map.isSourceLoaded(id)&&map.querySourceFeatures(id)
          .some(f=>Object.values(f.properties).includes(required))
      },{map,required},{timeout:20000})
      await look(17.65,50,'streets')
      if(corner){
        // Release GPS follow with a drag before shifting by a fixed amount.
        await page.mouse.move(127,318)
        await page.mouse.down()
        await page.mouse.move(161,318,{steps:5})
        await page.waitForTimeout(300)
        await page.mouse.up()
        await look(17.65,50,'shifted',-.00016)
      }
      await look(18.45,56,'close')
      await look(17.65,0,'plan')
      assert.equal(queries,1)
      console.log('Monaco 2012',road,required,'one simulated request')
    }finally{await map.dispose()}
  }
  return {center,layers,check}
}
