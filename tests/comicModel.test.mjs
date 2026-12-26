import {readdirSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {comicModel,comicLens} from '../src/street/motion/studio/comicModel.ts'

for(const [id,name] of ['zak','zoe'].entries()){
  const data=new Uint8Array(readFileSync(new URL('../public/street/athletes/'+name+'-comic.bin',import.meta.url))).buffer
  test(name+' keeps the visor removable without cutting the face or kit',()=>{
    const {vertices,indices,visor}=comicModel(data,id)
    const tags=new Set()
    const variants=[new Set(),new Set(),new Set()]
    const tag=i=>vertices[14*i+12]
    for(let i=0;i<indices.length;i+=3){
      const kind=tag(indices[i])
      assert.equal(tag(indices[i+1]),kind)
      assert.equal(tag(indices[i+2]),kind)
      assert.equal(i<visor,kind===6||kind===7)
      const design=vertices[14*indices[i]+13]
      assert.equal(vertices[14*indices[i+1]+13],design)
      assert.equal(vertices[14*indices[i+2]+13],design)
      if(i<visor)variants[design].add(kind)
      else assert.equal(design,0)
      tags.add(kind)
    }
    for(const kind of [1,2,3,4,5,6,7,9,10])assert.ok(tags.has(kind))
    for(const style of variants)assert.deepEqual(style,new Set([6,7]))
    assert.ok(data.byteLength<2_000_000)
  })
  test(name+' removes only the requested accessories from the same index buffer',()=>{
    const {vertices,indices,visor,firstIndex}=comicModel(data,id)
    assert.equal(firstIndex(false),0)
    assert.equal(firstIndex(true),visor)
    assert.equal(firstIndex(true,4),visor)
    assert.equal(firstIndex(true,0),visor) // face inspection keeps the earrings
    const start=firstIndex(true,1)
    assert.equal(start%3,0)
    assert.equal(start>visor,id===1)
    for(let i=visor;i<indices.length;i++){
      assert.equal(vertices[14*indices[i]+12]===8,i<start)
    }
  })
  test(name+' fits three wraparound lenses and mirrored arm tips',()=>{
    const {vertices:v}=comicModel(data,id)
    const points=new DataView(v.buffer,v.byteOffset,v.byteLength)
    const mm=i=>points.getInt16(i,true)/14.5
    const lensHeights=[]
    for(let style=0;style<3;style++){
      let bridge=Infinity,top=-Infinity,bottom=Infinity
      const arms=[false,false]
      for(let i=0;i<v.length;i+=14){
        if(v[i+13]!==style)continue
        const x=mm(i),y=mm(i+2)-(id?1534.4:1573.7),z=mm(i+4)
        if(v[i+12]===7){
          top=Math.max(top,y)
          bottom=Math.min(bottom,y)
          if(Math.abs(x)<1&&y<0)bridge=Math.min(bridge,z)
        }
        if(v[i+12]===6&&z<26&&Math.abs(x)>74&&Math.abs(y)<14)
          arms[Number(x>0)]=true
      }
      assert.deepEqual(arms,[true,true])
      // Model space in mm. Bound the lens depth above the nasal bridge.
      const clearance=bridge-(id?149:145)
      assert.ok(clearance>=7&&clearance<=17)
      lensHeights.push(top-bottom)
    }
    const [original,sprint,alpine]=lensHeights
    assert.ok(sprint<original-2&&alpine>original+3)
  })
  test(name+' keeps relaxed fingers clear of the shorts on both sides',()=>{
    const {vertices:v,indices}=comicModel(data,id)
    const points=new DataView(v.buffer,v.byteOffset,v.byteLength)
    const point=i=>[0,2,4].map(axis=>points.getInt16(i*14+axis,true)/14.5)
    const hands=[],shorts=[]
    for(let i=0;i<indices.length;i+=3){
      const kind=v[indices[i]*14+12]
      if(kind!==1&&kind!==2)continue
      const tri=[point(indices[i]),point(indices[i+1]),point(indices[i+2])]
      const [x,y,z]=[0,1,2].map(k=>tri.map(p=>p[k]))
      if(Math.max(...y)<630||Math.min(...y)>925)continue
      if(kind===1&&Math.min(...x.map(Math.abs))<207)continue
      const box={tri,left:Math.min(...x),right:Math.max(...x),bottom:Math.min(...y),
        top:Math.max(...y),back:Math.min(...z),front:Math.max(...z)}
      if(kind===1)hands.push(box)
      else if(Math.max(...x.map(Math.abs))>195)shorts.push(box)
    }
    assert.ok(hands.some(t=>t.left>0)&&hands.some(t=>t.right<0)&&shorts.length>0)
    // Quickly reject separated boxes. For close pairs require a separating
    // plane with at least two model millimetres between their projections.
    const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
    const edges=t=>t.map((p,i)=>p.map((x,k)=>x-t[(i+1)%3][k]))
    for(const a of hands)for(const b of shorts){
      if(a.left>=b.right+2||b.left>=a.right+2||a.bottom>=b.top+2||b.bottom>=a.top+2||
        a.back>=b.front+2||b.back>=a.front+2)continue
      const e=edges(a.tri),f=edges(b.tri)
      const axes=[cross(e[0],e[1]),cross(f[0],f[1]),...e.flatMap(s=>f.map(t=>cross(s,t)))]
      assert.ok(axes.some(([x,y,z])=>{
        const length=Math.hypot(x,y,z)
        if(length<1e-8)return false
        const dot=p=>x*p[0]+y*p[1]+z*p[2]
        const u=a.tri.map(dot),w=b.tri.map(dot)
        return Math.max(Math.min(...u)-Math.max(...w),Math.min(...w)-Math.max(...u))>=2*length
      }),name+' hand near shorts at '+Math.round(a.bottom)+' mm')
    }
  })
  test(name+' rejects a stale, damaged or swapped model',()=>{
    assert.throws(()=>comicModel(data,1-id))
    assert.throws(()=>comicModel(data.slice(0,10),id))
    const copy=data.slice(0)
    new Uint8Array(copy)[50]^=1
    assert.throws(()=>comicModel(copy,id))
    new DataView(copy).setUint32(4,0xffffffff,true)
    assert.throws(()=>comicModel(copy,id),/ranges/)
  })
  test(name+' keeps feet, fingers and crown in frame throughout the turn',()=>{
    const {vertices}=comicModel(data,id)
    const view=new DataView(vertices.buffer,vertices.byteOffset,vertices.length)
    const val=i=>view.getInt16(i,true)/14500
    for(const aspect of [.39,.53,.76,1.1,1.8]){
      for(const portrait of [false,true]){
        const {height,y,depth,distance}=comicLens(id,portrait,aspect)
        let horizontal=0,vertical=0
        for(let i=0;i<vertices.length;i+=14){
          const x=val(i),dy=val(i+2)-y,z=val(i+4)-depth
          // Extrema under perspective at any yaw. Portrait crops below the neck.
          const radius=Math.sqrt(x*x+z*z)
          const ratio=radius/distance
          vertical=Math.max(vertical,(portrait?dy:Math.abs(dy))*2/(height*(1-ratio)))
          if(!portrait||vertices[i+12]===9)
            horizontal=Math.max(horizontal,radius*2/(height*aspect*Math.sqrt(1-ratio*ratio)))
        }
        assert.ok(horizontal<1&&vertical<1,JSON.stringify({aspect,portrait,horizontal,vertical}))
      }
    }
  })
}

test('Zoe keeps a relaxed arm line and the revised silhouette on both sides',()=>{
  const data=new Uint8Array(readFileSync(new URL('../public/street/athletes/zoe-comic.bin',import.meta.url))).buffer
  const {vertices:v}=comicModel(data,1)
  const points=new DataView(v.buffer,v.byteOffset,v.byteLength)
  const mm=i=>points.getInt16(i,true)/14.5
  for(const sign of [-1,1]){
    let thigh=0,hip=0,chest=0,shoulder=0,elbow=0,wrist=0,fingers=Infinity
    for(let i=0;i<v.length;i+=14){
      const x=sign*mm(i),y=mm(i+2),z=mm(i+4)
      if(x<0)continue
      if(v[i+12]===1){
        if(Math.abs(y-630)<14)thigh=Math.max(thigh,x)
        if(Math.abs(y-1020)<18)elbow=Math.max(elbow,x)
        if(Math.abs(y-840)<18)wrist=Math.max(wrist,x)
        if(x>212&&y>630)fingers=Math.min(fingers,y)
      }
      if(v[i+12]===2&&Math.abs(y-1280)<18)shoulder=Math.max(shoulder,x)
      if(v[i+12]===2&&x<150){
        if(Math.abs(y-810)<18)hip=Math.max(hip,-z)
        if(Math.abs(y-1200)<20)chest=Math.max(chest,z)
      }
    }
    assert.ok(thigh>189&&thigh<197)
    assert.ok(hip>143&&hip<155)
    assert.ok(shoulder>245&&shoulder<260)
    assert.ok(elbow>250&&elbow<270&&Math.abs(wrist-elbow)<10)
    assert.ok(fingers>686&&fingers<706)
    assert.ok(chest>189&&chest<210)
  }
})

test('only live team meshes, separate heads and their first-paint renders ship in the athlete folder',()=>{
  const files=readdirSync(new URL('../public/street/athletes/',import.meta.url)).sort()
  const names=['zak','zoe']
  assert.deepEqual(files,names.flatMap(id=>['body.webp','comic.bin','head.bin','portrait.webp'].map(file=>id+'-'+file)))
  for(const name of names)for(const [part,width,height] of [['body',464,1000],['portrait',360,360]]){
    const data=readFileSync(new URL('../public/street/athletes/'+name+'-'+part+'.webp',import.meta.url))
    assert.equal(data.toString('ascii',8,16),'WEBPVP8X')
    assert.ok(data[20]&16,'Transparent background required')
    assert.equal(data.readUIntLE(24,3)+1,width)
    assert.equal(data.readUIntLE(27,3)+1,height)
    assert.ok(data.byteLength<80000)
  }
})
