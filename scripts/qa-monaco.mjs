import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

// The three GPS fixes are actual vertices of named ways in the pinned
// extract. Neither the device location nor a remote provider is used.
export function monacoFixture(){
  const file=process.env.RUNNIT_QA_MONACO
  assert.ok(file,'Set RUNNIT_QA_MONACO to the local Monaco XML gzip fixture')
  const {layers,elements}=JSON.parse(execFileSync('python3',[fileURLToPath(new URL('./qa-monaco.py',import.meta.url)),file],
    {encoding:'utf8',maxBuffer:4*1024*1024}))
  const [longitude,latitude,road,required,bearing]=process.argv.includes('--old-town')?
    [7.4228138,43.7307486,'Rue Émile de Loth','church',145]:process.argv.includes('--stairs')?
    [7.4164067,43.7339088,'Chemin des Révoires','steps',-21]:
    [7.4134984,43.7322026,'Boulevard du Jardin Exotique','tree',-15]
  assert.ok(layers.transportation_name.some(f=>f.properties.name===road&&
    f.geometry.coordinates.some(([x,y])=>x===longitude&&y===latitude)))
  const center={longitude,latitude,accuracy:3}
  async function check(page,capture){
    let queries=0
    let fixes=[]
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
      const look=async(zoom,pitch,name)=>{
        await map.evaluate((m,camera)=>new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('Map never became idle')),35000)
          m.once('idle',()=>{clearTimeout(timer);resolve(true)})
          m.jumpTo(camera)
          m.triggerRepaint()
        }),{zoom,pitch,bearing,center:[longitude,latitude]})
        await page.waitForTimeout(700)
        await capture(name)
        const stats=await map.evaluate(m=>{
          const names=[...document.querySelectorAll('.runnit-street-names span')].map(n=>n.textContent)
          const visible=id=>m.getLayer(id)?m.queryRenderedFeatures(undefined,{layers:[id]}).length:0
          return {names,trees:visible('runnit-osm-trees'),stairs:visible('runnit-osm-lane-steps')}
        })
        console.log(name,JSON.stringify(stats))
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
      await look(18.45,56,'close')
      await look(17.65,0,'plan')
      assert.equal(queries,1)
      console.log('Monaco 2012',road,required,'one simulated request')
    }finally{await map.dispose()}
  }
  return {center,layers,check}
}
