import test from 'node:test';
import assert from 'node:assert/strict';
import { filmPose, heelRecovery } from '../src/street/motion/introPose.ts';
import { introKit, openReplayTrack } from '../src/street/motion/introTrack.ts';
import { choices, initialLook, switchModel } from '../src/street/motion/settings.ts';

test('film hairstyles and coach braids stay on valid joints in the shared 16-bit mesh',()=>{
  for(const hair of choices.hair.keys()){
    const look={...switchModel(initialLook,hair%2),hair};
    const m=introKit(look,false);
    const count=m.vertices.length/10;
    assert.ok(Number.isInteger(count)&&count<=65536);
    assert.ok(m.vertices.every(Number.isFinite));
    assert.ok(m.indices.every(index=>index<count));
    const locks=new Set();
    for(let i=9;i<m.vertices.length;i+=10){
      const joint=m.vertices[i];
      assert.ok(joint>=0&&joint<42);
      if(joint%1===.25)locks.add(Math.floor(joint));
    }
    assert.equal(locks.has(16),hair===5,'only the braided cut needs jointed plaits');
    assert.ok(locks.has(1)&&locks.has(29)&&locks.has(30));
    assert.ok(m.gateStart>m.railStart&&m.gateStart<m.roadStart);
    assert.equal(m.indices.length,m.roadStart+6);
  }
});

test('a saved High Braids look keeps its roots and swinging locks in replay',()=>{
  const look=switchModel(initialLook,1)
  assert.equal(choices.hair[look.hair],'High Braids')
  for(const hair of [look.hair,2]){
    const {vertices}=introKit({...look,hair},false,undefined,true)
    const tagged=vertices.filter((v,i)=>i%10===9&&v%1===.25)
    for(const joint of [15.25,16.25])assert.equal(tagged.includes(joint),hair===look.hair)
  }
})

test('the replay mirror follows the blue and pink Creator lenses independently of shirt trim',()=>{
  for(const accessory of [0,6,7])for(const accent of choices.accent.keys()){
    const {vertices}=introKit({...initialLook,accent,accessory},false,undefined,true)
    const i=vertices.findIndex((v,j)=>j%10===9&&v===15.5)
    assert.ok(i>0)
    assert.deepEqual(Array.from(vertices.subarray(i-3,i),v=>Math.round(v*255)),
      accent===3?[254,68,163]:[18,109,247])
  }
})

test('all replay faces keep their jaw width with and without the portrait texture',()=>{
  for(const look of [initialLook,switchModel(initialLook,1)]){
    const widths=[]
    for(const face of choices.face.keys()){
      const width=printed=>{
        const {vertices}=introKit({...look,face},false,undefined,true,printed)
        const jaw=[]
        for(let i=0;i<vertices.length;i+=10){
          if(Math.floor(vertices[i+9])===15&&vertices[i+1]===4)jaw.push(vertices[i+2])
        }
        return Math.max(...jaw)-Math.min(...jaw)
      }
      const measured=width(true)
      assert.equal(width(false),measured)
      widths.push(measured)
    }
    assert.equal(new Set(widths).size,choices.face.length)
    assert.ok(widths.every(width=>Number.isFinite(width)&&width>0))
    assert.ok(widths[0]>widths[1]&&widths[1]>widths[2]&&widths[2]>0)
  }
})

test('every hairstyle has a distinct replay silhouette without changing the race rig',()=>{
  for(const model of [0,1])for(const printed of [true,false]){
    const shapes=new Set()
    let torso
    for(const hair of choices.hair.keys()){
      const look={...switchModel(initialLook,model),hair}
      const {vertices,indices}=introKit(look,false,undefined,true,printed)
      assert.ok(vertices.every(Number.isFinite)&&vertices.length/10<65536)
      assert.ok(indices.every(i=>i<vertices.length/10))
      const head=[],body=[]
      for(let i=0;i<vertices.length;i+=10){
        const joint=Math.floor(vertices[i+9])
        const points=joint===15||joint===16?head:body
        points.push(...vertices.subarray(i,i+3))
      }
      torso??=body
      assert.deepEqual(body,torso)
      shapes.add(JSON.stringify(head))
    }
    assert.equal(shapes.size,choices.hair.length)
  }
})

test('each saved accessory has distinct head geometry in replay without changing the running rig',()=>{
  for(const look of [initialLook,switchModel(initialLook,1)]){
    const shapes=new Set()
    let torso
    for(const accessory of choices.accessory.keys()){
      const {vertices,indices}=introKit({...look,accessory},false,undefined,true)
      assert.ok(vertices.every(Number.isFinite)&&vertices.length/10<65536)
      assert.ok(indices.every(index=>index<vertices.length/10))
      const head=[],body=[]
      for(let i=0;i<vertices.length;i+=10){
        const bone=Math.floor(vertices[i+9])
        if(bone===15)head.push(...vertices.subarray(i,i+10))
        if(bone===14)body.push(...vertices.subarray(i,i+10))
      }
      shapes.add(JSON.stringify(head))
      torso??=body
      assert.deepEqual(body,torso)
    }
    assert.equal(shapes.size,choices.accessory.length)
  }
})

test('the ghost preview builds neither the film gate nor the cinematic hair layers',()=>{
  for(const rival of [undefined,switchModel(initialLook,1)]){
    const m=introKit(initialLook,true,rival);
    assert.equal(m.gateStart,m.roadStart);
    assert.ok(m.vertices.every((value,i)=>i%10!==9||value%1!==.25));
  }
});

test('paired accessory meshes fit the shared ghost buffer and preserve the lighter hair pass',()=>{
  const preset=switchModel(initialLook,1)
  for(const accessory of choices.accessory.keys()){
    const runner={...preset,accessory}
    const {vertices,indices,opponentStart,gateStart,roadStart}=introKit(runner,true,runner)
    const count=vertices.length/10
    assert.ok(count<65536&&opponentStart>0&&opponentStart<roadStart)
    assert.equal(gateStart,roadStart)
    assert.ok(indices.every(index=>index<count))
    assert.ok(vertices.every((v,i)=>Number.isFinite(v)&&(i%10!==9||v%1!==.25)))
  }
})

test('each film glove has four separate knuckles and a thumb on the palm side',()=>{
  const {vertices}=introKit(initialLook,false);
  for(const lane of [0,1,2]){
    for(const side of [1,-1]){
      const wrist=14*lane+(side===1?7:12);
      const knuckles=new Set();
      let thumb=false;
      for(let i=0;i<vertices.length;i+=10){
        if(vertices[i+9]!==wrist)continue;
        const x=vertices[i],y=vertices[i+1],z=side*vertices[i+2];
        if(y<=-72&&Math.abs(z)<4)knuckles.add(Math.round(x/5+.5));
        if(y<=-69&&x>2&&z< -8)thumb=true;
      }
      assert.equal(knuckles.size,4);
      assert.ok(thumb);
    }
  }
});

test('heel recovery mirrors both legs without stretching a shin or sliding at contact',()=>{
  let max=0;
  for(let i=0;i<200;i++){
    const pose=filmPose(i/200,0,.2)
    for(const limb of [pose.near,pose.far]){
      const clearance=376-pose.y-limb.reach
      const a=heelRecovery(limb.knee,clearance,1),b=heelRecovery(limb.knee,clearance,-1)
      assert.ok(Math.abs(Math.hypot(a.x,a.y,a.z)-86)<1e-8)
      assert.ok(a.y===-86*Math.cos(limb.knee*(Math.PI/180)))
      assert.ok(a.x===b.x&&a.z===-b.z&&a.z>=0)
      if(clearance<=7)assert.ok(a.z===0&&a.turn===0)
      max=Math.max(max,a.z)
    }
  }
  assert.ok(max>14&&max<21)
})

test('film jacket normals follow both the elliptical rib cage and its forward offset',()=>{
  const {vertices}=introKit(initialLook,false)
  let checked=0
  for(let i=0;i<vertices.length;i+=10){
    if(vertices[i+9]!==0||vertices[i+1]!==76)continue
    const c=(vertices[i]-1)/27,s=vertices[i+2]/38
    const [nx,ny,nz]=vertices.subarray(i+3,i+6)
    assert.ok(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-5)
    assert.ok(Math.abs(nx*(-27*s)+nz*38*c)<1e-4)
    // Neighbouring rings at 49 and 93, widths 28 and 45.
    assert.ok(Math.abs(nx*3*c+ny*44+nz*17*s)<1e-4)
    checked++
  }
  assert.equal(checked,12)
})

test('each cinematic leg has a continuous weighted knee from the calf to the thigh',()=>{
  const {vertices,indices,trailStart}=introKit(initialLook,false)
  for(const root of [0,14,28]){
    for(const shin of [4,9]){
      const group=shin+root+.125
      const rings=new Map()
      for(let i=0;i<vertices.length;i+=10){
        if(vertices[i+9]!==group)continue
        const y=vertices[i+1]
        rings.set(y,(rings.get(y)??0)+1)
        assert.ok(Math.abs(Math.hypot(...vertices.subarray(i+3,i+6))-1)<1e-5)
      }
      const rows=[...rings.keys()]
      assert.equal(rows[0],-91)
      assert.equal(rows.at(-1),79)
      assert.ok(rows.includes(0)&&rows.filter(y=>Math.abs(y)<16).length>=5)
      assert.ok([...rings.values()].every(n=>n===12))
      let triangles=0
      for(let i=0;i<trailStart;i+=3){
        if(vertices[indices[i]*10+9]!==group)continue
        assert.equal(vertices[indices[i+1]*10+9],group)
        assert.equal(vertices[indices[i+2]*10+9],group)
        triangles++
      }
      assert.equal(triangles,(rows.length-1)*24)
    }
  }
})

test('expanded replay allocates one player without rival, trail, gate or road geometry',()=>{
  for(const look of [initialLook,switchModel(initialLook,1)]){
    const kit=introKit(look,false,undefined,true);
    const count=kit.vertices.length/10;
    assert.ok(count>0&&count<65536);
    assert.ok(kit.vertices.every(Number.isFinite));
    assert.ok(kit.vertices.every((value,i)=>i%10!==9||value>=14&&value<28));
    assert.ok(kit.indices.length>0&&kit.indices.every(i=>i<count));
    assert.equal(kit.indices.length,kit.trailStart);
    assert.equal(kit.trailStart,kit.roadStart);
    assert.ok(count<introKit(look,false).vertices.length/20);
  }
});

test('stadium and replay shirt layers belong only to real outfits and follow their own torso joint',()=>{
  function panels(kit){
    const layers=new Set()
    for(let i=9;i<kit.vertices.length;i+=10){
      const bone=kit.vertices[i]
      if(bone%1!==.875)continue
      assert.ok(kit.vertices[i-8]>=12&&kit.vertices[i-8]<=113)
      layers.add(bone)
    }
    return [...layers]
  }
  for(const top of choices.top.keys()){
    const look={...initialLook,top}
    assert.deepEqual(panels(introKit(look,true)),[14.875])
    assert.deepEqual(panels(introKit(look,true,switchModel(look,1))),[14.875,28.875])
    assert.deepEqual(panels(introKit(look,false,undefined,true)),[14.875])
  }
  assert.deepEqual(panels(introKit(initialLook,false)),[])
  assert.deepEqual(panels(introKit(initialLook,false,undefined,true,false)),[])
  assert.deepEqual(panels(introKit(initialLook,true,undefined,false,false)),[])
})

test('expanded replay keeps Creator sleeve lengths and hoods even without the print',()=>{
  for(const top of choices.top.keys())for(const printed of [true,false]){
    const {vertices}=introKit({...initialLook,top},false,undefined,true,printed)
    const has=(bone,y)=>vertices.some((v,i)=>i%10===9&&v===bone&&vertices[i-8]===y)
    assert.equal(has(14,109),[0,3,4].includes(top),choices.top[top]+' hood')
    for(const arm of [20,25]){
      assert.equal(has(arm+.75,-30),![1,4,8].includes(top),choices.top[top]+' shoulder')
      assert.equal(has(arm,-66),[0,5,6].includes(top),choices.top[top]+' long sleeve')
    }
  }
})

test('only a textured solo replay reserves a layer for the saved portrait',()=>{
  const face=mesh=>mesh.vertices.some((v,i)=>i%10===9&&v===15.0625)
  assert.ok(face(introKit(initialLook,false,undefined,true)))
  assert.ok(!face(introKit(initialLook,false,undefined,true,false)))
  assert.ok(!face(introKit(initialLook,true,switchModel(initialLook,1))))
  assert.ok(!face(introKit(initialLook,false)))
})

test('expanded replay paints the Creator top and head once and releases both on close or upload failure',t=>{
  const prints=new Set(),paths=[]
  globalThis.Path2D=class {constructor(path){paths.push(path)}}
  t.after(()=>{delete globalThis.Path2D})
  const stub=methods=>new Proxy(methods,{get:(target,key)=>target[key]??(()=>{})})
  for(const top of [...choices.top.keys(),null,undefined]){
    const gradient=()=>stub({})
    const tile={getContext:()=>stub({canvas:tile,createLinearGradient:gradient,createRadialGradient:gradient})}
    const texture={},deleted=[],allocations=[]
    let uploads=0,printed=false,error=top===undefined?0x0505:0
    const gl=stub({
      NO_ERROR:0,getError(){const value=error;error=0;return value},
      createTexture:()=>texture,deleteTexture:value=>{if(value)deleted.push(value)},
      createProgram:()=>({}),createShader:()=>({}),getProgramParameter:()=>true,createBuffer:()=>({}),
      texStorage3D(_target,levels,_format,width,height,layers){allocations.push([levels,width,height,layers])},
      texSubImage3D(){
        uploads++
        if(top===null&&uploads===2)throw Error('portrait upload interrupted')
        if(top!=null&&uploads===1)prints.add(JSON.stringify(paths))
      },
      bufferData(_target,array){
        if(array instanceof Float32Array)printed=array.some((v,i)=>i%10===9&&v===14.875)
      }
    })
    const canvas={width:448,height:448,getContext:()=>gl,ownerDocument:{createElement:()=>tile}}
    paths.length=0
    const replay=openReplayTrack(canvas,{...initialLook,top:top??8})
    assert.ok(replay)
    assert.equal(printed,top!=null)
    assert.equal(deleted.length,top==null?1:0)
    assert.equal(tile.width*tile.height,1)
    const start=replay.paint(0,100)
    const middle=replay.paint(50,100)
    assert.equal(start.length,3)
    assert.notDeepEqual(start,middle)
    assert.deepEqual(replay.paint(0,100),start,'seeking must reproduce the same contact shadows')
    for(const layer of [...start,...middle]){
      assert.ok(Object.values(layer).every(Number.isFinite))
      assert.ok(layer.width>0&&layer.height>0&&layer.opacity>0&&layer.opacity<=1)
    }
    assert.equal(uploads,2)
    assert.deepEqual(allocations,[[6,128,128,2]])
    replay.close()
    assert.equal(deleted.length,1)
    assert.equal(deleted[0],texture)
  }
  assert.equal(prints.size,choices.top.length)
})

test('stadium runners share the selected head and hair mesh on both lanes',()=>{
  for(const field of ['accessory','hair']){
    const variants=new Set()
    for(const id of choices[field].keys()){
      const look={...initialLook,[field]:id}
      const {vertices}=introKit(look,true,look)
      const heads=[[],[]]
      for(let i=0;i<vertices.length;i+=10){
        const bone=vertices[i+9]
        const lane=Math.floor(bone/14)-1
        const part=bone%14
        if((lane===0||lane===1)&&part>=1&&part<3)
          heads[lane].push(...vertices.subarray(i,i+9),part)
      }
      assert.deepEqual(heads[0],heads[1])
      variants.add(JSON.stringify(heads[0]))
      if(field==='accessory'&&id===0)
        assert.ok(vertices.some((v,i)=>i%10===9&&v===15.5),'visor needs its reflective material')
    }
    assert.equal(variants.size,choices[field].length)
  }
})

test('actual shoe vertices stay above the replay track during launch, flight, support and finish',()=>{
  let joints
  const feet=new Map([[19,[]],[24,[]]])
  const gl=new Proxy({
    NO_ERROR:0,getError:()=>0,
    createProgram:()=>({}),createShader:()=>({}),getProgramParameter:()=>true,createBuffer:()=>({}),
    bufferData(_target,array){
      if(!(array instanceof Float32Array))return
      for(let i=0;i<array.length;i+=10)feet.get(Math.floor(array[i+9]))?.push([array[i],array[i+1]])
    },
    uniform4fv(_key,values){joints=values}
  },{get:(target,key)=>target[key]??(()=>{})})
  const canvas={width:448,height:448,getContext:()=>gl,ownerDocument:{createElement:()=>({getContext:()=>null})}}
  const replay=openReplayTrack(canvas,initialLook)
  for(const [bone,points] of feet){
    assert.ok(points.length>10)
    let support=false,flight=false
    for(const distance of [50,60,75,100]){
      for(let sample=0;sample<=200;sample++){
        const metres=sample===200?distance:sample/10
        const layers=replay.paint(metres,distance)
        const pitch=joints[4*bone+3],c=Math.cos(pitch),s=Math.sin(pitch)
        let clearance=Infinity
        for(const [x,y] of points)clearance=Math.min(clearance,joints[4*bone+1]+x*s+y*c)
        assert.ok(clearance>=-1e-4,'foot '+bone+' at '+metres)
        const shadow=layers[bone===19?1:2]
        if(clearance<1){support=true;assert.ok(shadow.opacity>.9)}
        if(clearance>70){flight=true;assert.ok(shadow.opacity<.1)}
      }
    }
    assert.ok(support&&flight)
  }
  replay.close()
})

test('the two replay hoodies keep their own sleeve, rib cage and waist even without a texture',()=>{
  for(const printed of [true,false])for(const build of choices.build.keys()){
    const profiles=[0,1].map(model=>{
      const look={...switchModel(initialLook,model),top:3,build}
      const {vertices:v}=introKit(look,false,undefined,true,printed)
      let biceps=0,chest=0,waist=0,sleeve=0
      for(let i=0;i<v.length;i+=10){
        const x=v[i],y=v[i+1],z=Math.abs(v[i+2]),tag=v[i+9]
        if(tag===20&&y===-40)biceps=Math.max(biceps,x)
        if(tag===20.75)sleeve=Math.min(sleeve,y)
        if(tag===(printed?14.875:14)&&y===81)chest=Math.max(chest,z)
        if(tag===14&&y===36)waist=Math.max(waist,z)
      }
      return {biceps,chest,waist,sleeve}
    })
    const [track,split]=profiles
    assert.ok(track.biceps>split.biceps&&split.biceps>0)
    assert.ok(track.chest>split.chest&&split.chest>split.waist)
    assert.ok(split.sleeve<track.sleeve&&track.sleeve<0)
    assert.ok(track.waist===0&&split.waist>0)
  }
})

test('shorts follow the two thighs and the split hem rises only on the outer side in replay',()=>{
  for(const [legs,tag,depth] of [[1,.5625,53],[3,.4375,39],[6,.6875,67]]){
    for(const model of [0,1]){
      const look={...switchModel(initialLook,model),legs,top:3}
      const {vertices:v}=introKit(look,false,undefined,true)
      for(const joint of [17,22]){
        let bottom=0,side=0,count=0
        for(let i=0;i<v.length;i+=10){
          if(v[i+9]!==joint+tag)continue
          const y=v[i+1],z=v[i+2]*(joint===17?1:-1)
          bottom=Math.min(y,bottom)
          if(z>14&&Math.abs(v[i])<4)side=Math.min(side,y)
          count++
        }
        assert.ok(count>200)
        assert.ok(Math.abs(bottom+depth)<2)
        assert.ok(side<0)
        assert.equal(side-bottom>4,legs===3)
      }
      const ghost=introKit(look,true)
      assert.equal(ghost.vertices.some((v,i)=>i%10===9&&v%1===tag),false)
    }
  }
})

test('eight modular leg cuts stay distinct on both runners at every build',()=>{
  for(const model of [0,1])for(const build of choices.build.keys()){
    const variants=[]
    for(const legs of choices.legs.keys()){
      const look={...switchModel(initialLook,model),legs,build}
      const {vertices:v,indices}=introKit(look,false,undefined,true)
      assert.ok(v.every(Number.isFinite)&&v.length/10<65536)
      assert.ok(indices.every(i=>i<v.length/10))
      const cut=[]
      for(const bone of [18,23]){
        const rows=new Map()
        for(let i=0;i<v.length;i+=10){
          const joint=v[i+9]
          if(joint>=bone-1&&joint<bone+1)cut.push(...v.subarray(i,i+10))
          if(joint!==bone+.125)continue
          const height=v[i+1]
          if(!rows.has(height))rows.set(height,[])
          rows.get(height).push(v.subarray(i,i+10))
          assert.ok(Math.abs(Math.hypot(...v.subarray(i+3,i+6))-1)<1e-5)
        }
        const heights=[...rows.keys()]
        assert.equal(heights[0],-91)
        assert.equal(heights.at(-1),[2,4,5,7].includes(legs)?105:79)
        assert.ok(heights.includes(0)&&heights.every((y,i)=>!i||y>heights[i-1]))
        if(legs===7||legs===5){
          const color=y=>Array.from(rows.get(y)[0].slice(6,9),n=>Math.round(255*n))
          assert.deepEqual(color(-45),legs===7?choices.skin[look.skin].slice(1).match(/../g).map(x=>parseInt(x,16)):color(0))
          if(legs===7){
            const edge=rows.get(-32)
            assert.equal(edge.length,32)
            const cuff=[]
            for(let i=0;i<v.length;i+=10){
              if(v[i+9]===bone&&v[i+1]===Math.fround(-32.4))cuff.push(v.subarray(i,i+3))
            }
            assert.equal(cuff.length,16)
            for(let i=0;i<16;i++){
              assert.deepEqual(edge[i].subarray(0,3),edge[i+16].subarray(0,3))
              const angle=i*Math.PI/8
              const clearance=(cuff[i][0]-edge[i][0])*Math.cos(angle)+(cuff[i][2]-edge[i][2])*Math.sin(angle)
              assert.ok(clearance>.49,'shin protrudes through Capri cuff')
            }
          }
        }
      }
      const bytes=Buffer.from(new Float32Array(cut).buffer)
      assert.ok(!variants.some(previous=>bytes.equals(previous)),'duplicate '+choices.legs[legs])
      variants.push(bytes)
    }
  }
})

test('live track contains the stadium and effects with zero legacy runner indices',()=>{
  for(const ghost of [true,false]){
    const stage=look=>introKit(look,ghost,undefined,false,false,undefined,undefined,true);
    const track=stage(initialLook);
    assert.equal(track.trailStart,0);
    assert.equal(track.opponentStart,0);
    assert.ok(track.splashStart>0&&track.gateStart>track.railStart);
    assert.equal(track.roadStart>track.gateStart,!ghost);
    assert.ok(track.indices.every(index=>index<track.vertices.length/10));
    assert.ok(track.vertices.every(Number.isFinite));
    const alternate=stage({...initialLook,model:1,hair:5,top:8,legs:7,accessory:7});
    assert.deepEqual(alternate.indices,track.indices);
    assert.deepEqual(alternate.vertices,track.vertices);
  }
})
