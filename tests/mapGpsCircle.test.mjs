import test from 'node:test'
import assert from 'node:assert/strict'
import {gpsCircle,attachGpsCircle} from '../src/lib/mapGpsCircle.ts'
import {MAX_ACCURACY_M} from '../src/lib/sprintGps.ts'

test('accuracy follows the measured distance, including at high latitudes',()=>{
  for(const lat of [-78,0,49,71])for(const meters of [.5,3,MAX_ACCURACY_M]){
    const points=gpsCircle(179.99999,lat,meters)
    assert.equal(points.length,32)
    for(const [x,y] of points){
      const d=Math.hypot((x-179.99999)*Math.cos(lat*Math.PI/180),y-lat)*111195
      assert.ok(Math.abs(d-meters)<.001)
    }
  }
})

test('missing, weak or unprojectable fixes do not even mount an overlay',()=>{
  for(const coords of [[-181,0,4],[12,86,3],[12,NaN,3],[Infinity,0,4],
    ...[undefined,NaN,0,-1,MAX_ACCURACY_M+1,Infinity].map(m=>[13,52,m])])
    assert.equal(attachGpsCircle({},...coords),undefined)
})

test('circle uses the nearest world copy, tracks zoom and tilt and releases its listeners',t=>{
  const events=new Map()
  let svg,scale=111195,tilt=1
  const map={
    getCanvas:()=>({after(el){svg=el}}),getCenter:()=>({lng:-180}),getRenderWorldCopies:()=>true,
    project:([lng,lat])=>({x:(lng+180)*scale,y:lat*scale*tilt}),
    on:(name,fn)=>events.set(name,fn),
    off:(name,fn)=>{assert.equal(events.get(name),fn);events.delete(name)}
  }
  const document=globalThis.document
  t.after(()=>{if(document)globalThis.document=document;else delete globalThis.document})
  globalThis.document={createElementNS:()=>({
    setAttribute(key,value){this[key]=value},append(...nodes){this.nodes=nodes},remove(){svg=undefined}
  })}
  const stop=attachGpsCircle(map,180,0,10)
  assert.equal(svg['aria-hidden'],'true')
  assert.match(svg.nodes[0].d,/^M10\.00,0\.00L/)
  assert.equal(svg.nodes[0].d,svg.nodes[1].d)
  tilt=.5
  events.get('move')()
  assert.ok(svg.nodes[0].d.includes('L0.00,5.00L'))
  tilt=.45
  events.get('idle')()
  assert.ok(svg.nodes[0].d.includes('L0.00,4.50L'))
  scale/=10
  events.get('resize')()
  assert.equal(svg.nodes[0].d,'')
  stop()
  assert.equal(svg,undefined)
  assert.equal(events.size,0)
})
