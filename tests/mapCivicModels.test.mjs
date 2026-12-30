import test from 'node:test'
import assert from 'node:assert/strict'
import {landmarkMesh} from '../src/lib/mapLandmarkMesh.ts'
import {civicModel} from '../src/lib/mapCivicModels.ts'

const kinds=['church','chapel','townhall','school','university','museum','station','hospital','worship','castle','monument','garage']
const frame={width:32,depth:17,height:24,x:0,y:0,angle:0,seed:421}
function mesh(kind,bounds=frame){
  const data=[]
  civicModel(kind,landmarkMesh(bounds,data))
  return data
}

test('civic silhouettes are distinct, repeatable and opt in only for supported categories',()=>{
  const shapes=new Set()
  for(const kind of kinds){
    const data=mesh(kind)
    assert.deepEqual(mesh(kind),data)
    shapes.add(JSON.stringify(data.filter((_,i)=>i%20>=4&&i%20<16)))
    assert.ok(data.some((n,i)=>i%20===3&&n>0),kind+' has no night lighting')
  }
  assert.equal(shapes.size,kinds.length)
  assert.deepEqual(mesh('unknown'),[])
})

test('civic roofs retain curved, illuminated blue glazing above the occupied floors',()=>{
  for(const kind of kinds.filter(k=>k!=='monument')){
    const data=mesh(kind),heights=new Set()
    for(let i=0;i<data.length;i+=20){
      if(data[i+3]<=0||data[i+18]<=data[i+16])continue
      const z=[data[i+6],data[i+10],data[i+14]]
      if(Math.min(...z)<frame.height*.52||Math.max(...z)===Math.min(...z))continue
      for(const value of z)heights.add(Math.round(100*value/frame.height))
    }
    assert.ok(heights.size>=4,kind+' missing a layered canopy')
  }
})

test('narrow stalls open at the short end, while a wider garage has separate roller doors along its width',()=>{
  for(const [width,depth,doors,end] of [[6,3,1,true],[6.4,6,2,false],[16,5.8,5,false]]){
    const data=mesh('garage',{...frame,width,depth,height:3.1})
    const openings=[]
    for(let i=0;i<data.length;i+=20){
      if(data[i+3]!==.56)continue
      const points=[4,8,12].map(j=>data.slice(i+j,i+j+3))
      assert.ok(points.every(p=>p[end?0:1]>(end?width:depth)*.44))
      openings.push(points)
    }
    assert.equal(openings.length,doors*2)
    assert.ok(data.length/20<=100+20*doors)
  }
})

test('every civic model fits tight, elongated and rotated parcels without degenerate triangles',()=>{
  for(const kind of kinds)for(const [width,depth,height,angle] of [[6,6,9,0],[56,5,16,.91],[35,24,41,-2.14]]){
    const x=-137,y=309,s=Math.sin(angle),c=Math.cos(angle)
    const data=mesh(kind,{x,y,width,depth,height,angle,seed:123})
    assert.ok(data.length%20===0&&data.length/20<=1000,kind)
    let low=Infinity,high=-Infinity
    for(let i=0;i<data.length;i+=20){
      assert.ok(data[i+3]>=0&&data[i+3]<=1,kind)
      const points=[]
      for(let j=i+4;j<=i+12;j+=4){
        const dx=data[j]-x,dy=data[j+1]-y,z=data[j+2]
        assert.ok(Math.abs(dx*c+dy*s)<=width/2+1e-8,kind+' crosses X bound')
        assert.ok(Math.abs(dy*c-dx*s)<=depth/2+1e-8,kind+' crosses Y bound')
        points.push([dx,dy,z])
        low=Math.min(low,z)
        high=Math.max(high,z)
      }
      const [a,b,c0]=points
      const [u,v,w]=b.map((p,j)=>p-a[j]),[r,t,q]=c0.map((p,j)=>p-a[j])
      assert.ok(Math.hypot(v*q-w*t,w*r-u*q,u*t-v*r)>1e-8,kind+' zero area')
    }
    assert.equal(low,0,kind)
    assert.ok(Math.abs(high-height)<1e-8,kind)
  }
})
