// Offline companion to the synthetic district in qa-personal-menus.mjs.
// Only the PNGs are fixtures. Terrain, sampling and the Runner use the live map.
import assert from 'node:assert/strict'
import {crc32,deflateSync} from 'node:zlib'
import {gpsCircle} from '../src/lib/mapGpsCircle.ts'

const active=new WeakMap()
const aws=/^https:\/\/s3\.amazonaws\.com\/elevation-tiles-prod\/terrarium\//
const origin=[10.237,48.761]
const rad=origin[1]*Math.PI/180
const worldX=(origin[0]+180)/360,worldY=(1-Math.asinh(Math.tan(rad))/Math.PI)/2
const circumference=2*Math.PI*6378137*Math.cos(rad)
const size=256
const samples=[[0,0],[-95,70],[95,70],[35,165]].map(([east,north])=>
  [origin[0]+360*east/circumference,origin[1]+north/111319.49])

function chunk(name,data){
  const buffer=Buffer.alloc(data.length+12)
  buffer.writeUInt32BE(data.length)
  buffer.write(name,4,'ascii')
  data.copy(buffer,8)
  buffer.writeUInt32BE(crc32(buffer.subarray(4,-4)),buffer.length-4)
  return buffer
}

function terrarium(z,x,y){
  const units=2**z*size,step=circumference/units
  const stride=1+3*size,rows=Buffer.alloc(size*stride)
  // Sample pixel centres on a single Mercator surface across every zoom
  // and tile. A shallow valley under the Runner rises into two ridges.
  const east=Array.from({length:size},(_,i)=>(x*size+i+.5-worldX*units)*step)
  for(let j=0;j<size;j++){
    const n=(worldY*units-y*size-j-.5)*step
    const ridge=135*Math.exp(-(((n-535)/265)**2))
    for(let i=0;i<size;i++){
      const e=east[i],offset=j*stride+1+i*3
      const hill=1-Math.exp(-(e*e+n*n)/24000)
      const height=460+hill*(24+7*Math.sin(e/86+n/124)+ridge*(.72+.28*Math.cos(e/132)))
      rows.writeUIntBE(Math.round((height+32768)*256),offset,3)
    }
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(size)
  header.writeUInt32BE(size,4)
  header[8]=8
  header[9]=2
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(rows,{level:1})),chunk('IEND',Buffer.alloc(0))])
}

async function toggle(page,state,on){
  await page.locator('.map-weather-switch').tap()
  const sheet=page.locator('dialog.map-weather-sheet[open]')
  const button=sheet.getByRole('button',{name:on?'Relief einschalten':'Relief ausschalten',exact:true})
  await button.waitFor()
  if(on){
    assert.match(await sheet.locator('.map-relief').innerText(),/AWS.*IP-Adresse.*Kachel-IDs/)
    assert.equal(state.requests,0,'Opening the sheet must not request elevation')
  }
  state.permitted=on
  await button.tap()
  await sheet.waitFor({state:'detached'})
}

async function inspect(page,state,on){
  const result=await page.waitForFunction(({probe,samples,on,source,ring})=>{
    const {map,errors}=probe
    if(errors.length)throw Error('MapLibre: '+errors.join(', '))
    if(document.querySelector('.map-weather-switch')?.textContent.includes('Kein Relief'))throw Error('Terrain unavailable')
    const terrain=map.getTerrain()
    if(Boolean(terrain)!==on || map.isMoving())return false
    if(on && !map.isSourceLoaded(terrain.source))return false
    if(!on && (map.getSource(source) || map.getLayer('runnit-hillshade')))return false
    const heights=samples.map(p=>map.queryTerrainElevation(p))
    if(on ? !heights.every(h=>Number.isFinite(h)&&h>0) : heights.some(h=>h!==null))return false
    const hero=document.querySelector('.map-athlete[data-live] canvas')
    if(!hero || !hero.width || !hero.height || window.qaRunnerPasses!==3)return false
    const box=hero.getBoundingClientRect()
    if(!box.width || !box.height || box.bottom<=0 || box.top>=innerHeight ||
      box.right<=0 || box.left>=innerWidth || getComputedStyle(hero).visibility==='hidden')return false
    const dem=on?map.getSource(terrain.source):null
    const path=document.querySelector('.map-gps-circle path')?.getAttribute('d')
    const trace=path?.match(/-?\d+\.\d+/g)?.map(Number)
    if(ring && trace?.length!==ring.length*2)return false
    const error=ring?Math.max(...ring.map((point,i)=>{
      const {x,y}=map.project(point)
      return Math.hypot(x-trace[i*2],y-trace[i*2+1])
    })):null
    if(error!==null && error>=.01)return false
    return {source:terrain?.source,type:dem?.type,encoding:dem?.encoding,tileSize:dem?.tileSize,
      exaggeration:terrain?.exaggeration??1,heights,pitch:map.getPitch(),
      hero:[Math.round(box.width),Math.round(box.height)],error}
  },{probe:state.probe,samples,on,source:state.source,
    ring:process.argv.includes('--guidance')?gpsCircle(...origin,12):null},{timeout:45000,polling:150})
  const metrics=await result.jsonValue()
  await result.dispose()
  if(metrics.error!==null){
    console.log('GPS ring projection error in CSS px',metrics.error,'relief',on)
    assert.ok(metrics.error<.01,'GPS accuracy ring must match the terrain under the runner')
  }
  assert.deepEqual(state.errors,[])
  assert.equal(await page.locator('.runnit-map-alerts:visible,.map-weather-sheet[open]').count(),0)
  await page.locator('.runnit-gl-gps:not([data-warning])').waitFor()
  assert.ok(metrics.pitch>45,'3D view was lost')
  return {...metrics,tiles:state.tiles.size,requests:state.requests}
}

async function cleanup(page,state){
  await page.unroute(aws,state.handle)
  await state.probe.evaluate(({map,listener})=>{map.off('error',listener)})
  await state.probe.dispose()
  active.delete(page)
}

export async function checkRelief(page){
  assert.ok(!active.has(page),'Terrain check already active')
  // MapClimate owns the switch. Read its existing map prop via React 18
  // without publishing an app global, replacing a method or creating a map.
  const probe=await page.locator('.map-weather-switch').evaluateHandle(button=>{
    const key=Object.keys(button).find(k=>k.startsWith('__reactFiber$'))
    for(let node=button[key];node;node=node.return){
      const map=node.memoizedProps?.map
      if(!map?.queryTerrainElevation || map.getCanvas()!==document.querySelector('.runnit-gl-canvas canvas.maplibregl-canvas'))continue
      if(map.getTerrain())throw Error('Terrain active before consent')
      const errors=[]
      const listener=e=>errors.push(e.error?.message??'Map error')
      map.on('error',listener)
      return {map,errors,listener}
    }
    throw Error('Cannot inspect the existing MapClimate map')
  })
  const state={probe,tiles:new Set(),requests:0,permitted:false,errors:[]}
  state.handle=async route=>{
    const req=route.request(),headers=await req.allHeaders()
    const parts=req.url().replace(aws,'').match(/^(\d+)\/(\d+)\/(\d+)\.png$/)
    const [z,x,y]=parts?parts.slice(1).map(Number):[]
    state.requests++
    if(!state.permitted || !parts || z>13 || x>=2**z || y>=2**z || req.method()!=='GET' ||
      headers.authorization || headers.apikey || headers.cookie || headers.referer){
      state.errors.push('Unexpected or unauthorised terrain request')
      return route.abort()
    }
    state.tiles.add(parts[0])
    return route.fulfill({contentType:'image/png',headers:{'access-control-allow-origin':new URL(page.url()).origin},
      body:terrarium(z,x,y)})
  }
  active.set(page,state)
  await page.route(aws,state.handle)
  try{
    await toggle(page,state,true)
    const metrics=await inspect(page,state,true)
    state.source=metrics.source
    assert.deepEqual([metrics.source,metrics.type,metrics.encoding,metrics.tileSize,metrics.exaggeration],
      ['runnit-terrain','raster-dem','terrarium',256,1])
    assert.ok(metrics.tiles>0,'No elevation tiles were decoded')
    const values=metrics.heights.map(h=>h/metrics.exaggeration)
    assert.ok(Math.abs(values[0]-460)<5,'Wrong Terrarium height at the Runner')
    const rise=Math.max(...values)-Math.min(...values)
    assert.ok(rise>9,'The view is still flat')
    return {...metrics,rise}
  }catch(error){
    await cleanup(page,state)
    throw error
  }
}

export async function stopRelief(page){
  const state=active.get(page)
  assert.ok(state,'Run checkRelief before stopRelief')
  try{
    await toggle(page,state,false)
    const metrics=await inspect(page,state,false)
    assert.deepEqual(metrics.heights,samples.map(()=>null))
    return metrics
  }finally{await cleanup(page,state)}
}
