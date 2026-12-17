import test from 'node:test';
import assert from 'node:assert/strict';
import { choices, initialLook, switchModel } from '../src/street/motion/settings.ts';
import { registerHooks } from 'node:module';

// The offline gallery and Vite resolve this relative import without an
// extension. Supply that single resolution while Node imports the same mesh.
const mesh = new URL('../src/street/motion/studio/mesh.ts',import.meta.url);
const hooks = registerHooks({
  resolve(specifier,context,next) {
    if(context.parentURL===mesh.href && specifier==='../settings')return next('../settings.ts',context);
    return next(specifier,context);
  }
});
const {stride,tailor} = await import(mesh.href).finally(()=>hooks.deregister());

test('full-size runner and catalogue keep the same face landmarks and atlas edges', () => {
  for (const model of [0,1]) {
    const kit = switchModel(initialLook, model);
    for (const face of choices.face.keys()) {
      const look = {...kit, face};
      const live = tailor(look).vertices;
      const portrait = tailor({...look, accessory:1}, 'face').vertices;
      const landmarks = vertices => {
        const points = [];
        for (let i=0; i<vertices.length; i+=stride) {
          const u = vertices[i+9], v = vertices[i+10];
          if (vertices[i+11]%16 !== 1 || (u!==0 && u!==.5 && u!==1)) continue;
          points.push([u,v, ...vertices.subarray(i,i+3)]);
        }
        return points;
      };
      const rows = landmarks(live);
      assert.ok(rows.length>0);
      assert.deepEqual(rows, landmarks(portrait));
      const [rear,front] = rows.slice(-3);
      // The final ring under the chin closes at a point. Lifting its
      // rear vertex by angle alone used to leave a 1.75 cm spike.
      assert.ok(Math.hypot(...rear.slice(2).map((value,i)=>value-front[i+2])) < .4);
      for(let i=0;i<rows.length;i+=3) {
        const [left,centre,right] = rows.slice(i,i+3);
        assert.deepEqual([left[0],centre[0],right[0]], [0,.5,1]);
        for(let j=1;j<5;j++) assert.ok(Math.abs(left[j]-right[j])<1e-5);
      }
    }
  }
});

test('both portrait meshes double the central texel density without folding the temples', () => {
  for(const sample of [undefined,'face']){
    const {vertices}=tailor(initialLook,sample);
    const ring=[];
    for(let i=0;i<vertices.length;i+=stride){
      if(vertices[i+11]%16===1 && vertices[i+10]===0)ring.push(vertices[i+9]);
    }
    const steps=ring.length-1;
    assert.ok(steps>0);
    assert.equal(ring[0],0);
    assert.equal(ring[steps],1);
    for(let i=1;i<=steps;i++){
      assert.ok(ring[i]>ring[i-1]);
      assert.ok(Math.abs(ring[i]+ring[steps-i]-1)<1e-6);
      if(Math.abs(i/steps-.5)<=.1875)assert.ok(Math.abs(ring[i]-(2*i/steps-.5))<1e-6);
    }
  }
});

test('the most detailed clothing and hair fit the shared 16-bit index buffer', () => {
  // Include the wide-leg outfit and both heads. Braids, earrings and
  // undercut layers do not all reach their largest size on the same model.
  for (const [model,legs] of [[1,0],[1,4],[0,4]]) for (const hair of choices.hair.keys()) {
    const {vertices,indices} = tailor({...switchModel(initialLook,model), top:3, legs, shoes:3, accessory:0, hair});
    const count = vertices.length / stride;
    assert.ok(count>0 && count<=65535 && Number.isInteger(count));
    assert.ok(indices instanceof Uint16Array && indices.length%3===0);
    assert.ok(indices.every(index => index<count));
    assert.ok(vertices.every(Number.isFinite));
  }
});

test('tucking a cargo cuff into a high-top does not change the cached pants photograph', () => {
  const look = {...initialLook, legs:4};
  assert.deepEqual(tailor(look,'legs'), tailor({...look, shoes:2}, 'legs'));
});

test('inspection uses the worn shoe around its own pivot without drawing any other body part', () => {
  for(const shoes of choices.shoes.keys()){
    const look={...initialLook,shoes};
    const {indices,vertices,shoe}=tailor(look);
    const {first,count,center}=shoe;
    assert.ok(first>0&&first%3===0&&count>0&&count%3===0);
    assert.equal(first+count,indices.length);
    assert.ok(center.every(Number.isFinite));
    const materials=new Set();
    for(const index of indices.subarray(first)){
      const pos=index*stride;
      assert.ok(Math.abs(vertices[pos]-center[0])<20);
      assert.ok(vertices[pos+1]<21);
      assert.ok(Math.abs(vertices[pos+2]-center[2])<20);
      materials.add(vertices[pos+11]);
    }
    assert.ok(materials.has(10));
    assert.ok([...materials].every(m=>[0,6,10].includes(m)));
    assert.equal(tailor(look,'shoes').shoe,undefined);
  }
});

test('face inspection omits just the optical assembly, keeps ears, hoops and footwear',()=>{
  for(const model of [0,1]){
    for(const accessory of choices.accessory.keys()){
      const look={...switchModel(initialLook,model),accessory};
      const {vertices,indices,shoe,opticsCount}=tailor(look);
      assert.ok(shoe.first>=opticsCount);
      assert.equal(shoe.first+shoe.count,indices.length);
      assert.equal(opticsCount%3,0);
      assert.equal(opticsCount>0,[0,5,6,7].includes(accessory));
      const seen=new Set(indices.subarray(opticsCount));
      const lens=new Set(indices.subarray(0,opticsCount));
      for(const index of lens){
        assert.ok(!seen.has(index));
        assert.ok(vertices[index*stride+1]>159);
        assert.equal(Math.floor(vertices[index*stride+11]/16),2);
      }
      assert.equal([...seen].some(index=>vertices[index*stride+11]%16===5),false);
      if([0,6,7].includes(accessory)&&model===1){
        assert.ok([...seen].some(index=>vertices[index*stride+11]===38 && vertices[index*stride+1]<161));
      }
    }
  }
});

test('colour changes preserve all mesh bytes and even the visor uses a palette slot', async()=>{
  const {palette,sameCut}=await import(mesh.href);
  for(const model of [0,1]){
    const look={...switchModel(initialLook,model),accessory:0};
    const original=tailor(look);
    const changed={...look,skin:5,tint:3,accent:look.accent===3?0:3,fabric:1};
    assert.ok(sameCut(look,changed));
    assert.deepEqual(tailor(changed),original);
    const slots=new Set();
    for(let i=6;i<original.vertices.length;i+=stride){
      if(original.vertices[i]<0)slots.add(original.vertices[i]);
    }
    assert.deepEqual(slots,new Set([-1,-2,-3,-4,-5]));
    assert.notDeepEqual(palette(changed),palette(look));
    for(const field of Object.keys(choices)){
      const next={...look,[field]:(look[field]+1)%choices[field].length};
      assert.equal(sameCut(look,next),['fabric','accent','tint','skin'].includes(field),field);
    }
  }
});

test('wide leg panels meet at the waist and keep their logo in live geometry and samples',()=>{
  for(const legs of [2,4])for(const build of choices.build.keys())for(const sample of [undefined,'legs']){
    const outfit={...initialLook,build,legs,shoes:4,top:3,hair:5};
    const {vertices}=tailor(outfit,sample);
    assert.ok(vertices.every(Number.isFinite));
    const rows=new Map();
    let logoVertices=0;
    for(let i=0;i<vertices.length;i+=stride){
      const x=vertices[i]-1.5, y=vertices[i+1], z=vertices[i+2];
      if(vertices[i+11]%16!==4)continue;
      const u=vertices[i+9];
      // The centre mark is at u=.5. An earlier UV remap stretched
      // part of it across the inside and back of the cargo pants.
      if(y>66&&y<75&&Math.abs(u-.5)<.055){
        assert.ok(z>5);
        logoVertices++;
      }
      if(y<83)continue;
      if(!rows.has(y))rows.set(y,{front:[],back:[]});
      if(Math.abs(x)<.8)rows.get(y)[z>0?'front':'back'].push([x,z]);
    }
    assert.ok(logoVertices>0);
    assert.ok(rows.size>=6);
    for(const {front,back} of rows.values()){
      for(const pair of [front,back]){
        assert.ok(pair.some(([x,z])=>x<0&&Math.abs(z)>9));
        assert.ok(pair.some(([x,z])=>x>0&&Math.abs(z)>9));
      }
    }
  }
});

test('the hairline shadow follows the cap, closes behind the head and clears the eyes',()=>{
  for(const sample of [undefined,'face']){
    const {vertices}=tailor(initialLook,sample);
    const rear=[],front=[];
    for(let i=0;i<vertices.length;i+=stride){
      if(vertices[i+11]%16!==1)continue;
      const u=vertices[i+9],v=vertices[i+10],light=vertices[i+6];
      assert.ok(light>=0&&light<=1);
      if(u===0)rear.push(light);
      if(u===1)assert.equal(light,rear.at(-1));
      if(u===.5)front.push(light);
      if(v>.4&&v<.83&&Math.abs(u-.5)<.24)assert.equal(light,1);
    }
    assert.ok(front.length&&front.length===rear.length);
    assert.ok(front.some(v=>v>0&&v<1));
    assert.ok(front.findIndex(v=>v===1)<rear.findIndex(v=>v===1));
  }
});

test('the sport crop stays close to the crown and below the raised undercut',()=>{
  for(const model of choices.model.keys())for(const sample of [undefined,'face']){
    function crown(hair){
      const {vertices}=tailor({...switchModel(initialLook,model),hair},sample);
      let height=-Infinity;
      for(let j=0;j<vertices.length;j+=stride){
        if(vertices[j+11]%16===7)height=Math.max(height,vertices[j+1]);
      }
      return height;
    }
    const short=crown(3);
    assert.ok(short>178&&short<crown(0)-1);
  }
});


test('both street hoodies keep their cut and elbow pose across builds',()=>{
  for(const model of [0,1])for(const build of choices.build.keys()){
    const outfit={...switchModel(initialLook,model),top:3,legs:3,build};
    const {vertices,indices}=tailor(outfit);
    assert.ok(vertices.every(Number.isFinite));
    assert.ok(indices.every(index=>index<vertices.length/stride));
    let navel=0,hem=Infinity,elbow=-Infinity,grip=Infinity;
    for(let i=0;i<vertices.length;i+=stride){
      const x=vertices[i],y=vertices[i+1],tag=vertices[i+11];
      if(tag===16+2)hem=Math.min(hem,y);
      if(tag===16+8&&y>101&&y<110)navel++;
      if(tag===48+8&&x>0){
        if(y>115&&y<128)elbow=Math.max(elbow,x);
        if(y<105)grip=Math.min(grip,x);
      }
    }
    assert.equal(hem>110,model===1);
    assert.equal(navel>0,model===1);
    assert.ok(elbow>36&&grip>5&&grip<21);
  }
});

test('welcome pose reaches out only on the chosen street hoodie, leaving catalogue samples alone',()=>{
  for(const model of [0,1]){
    const look={...switchModel(initialLook,model),top:3,legs:4,hair:5,shoes:3};
    const standing=tailor(look);
    const {vertices,indices}=tailor(look,undefined,'welcome');
    assert.ok(vertices.length/stride<=65535&&vertices.every(Number.isFinite));
    assert.ok(indices.every(i=>i<vertices.length/stride));
    let palm=0,thumb=0;
    for(let i=0;i<vertices.length;i+=stride){
      const [x,y,z]=vertices.subarray(i,i+3);
      if(x<0&&y>108&&y<135&&z>41){
        if(vertices[i+11]===48)palm++;
        if(vertices[i+11]===56&&y>121&&z<50)thumb++;
      }
    }
    assert.ok(thumb>10&&palm>10);
    assert.notDeepEqual(vertices,standing.vertices);
    assert.deepEqual(tailor(look,'top','welcome'),tailor(look,'top'));
    assert.deepEqual(tailor({...look,top:0},undefined,'welcome'),tailor({...look,top:0}));
  }
});

test('raised wrists and finger pads use the spare mesh channels without baking a skin tone',()=>{
  for(const model of [0,1]){
    const outfit={...switchModel(initialLook,model),top:3,legs:4,shoes:3,hair:5};
    const raised=tailor(outfit,undefined,'welcome');
    const {vertices:v}=raised;
    let contact=0,light=0,thumb=0;
    for(let i=0;i<v.length;i+=stride){
      if(v[i+11]!==56)continue;
      const g=v[i+7],b=v[i+8];
      assert.equal(v[i+6],-3);
      assert.ok(g>=0&&g<=.611&&b>=0&&b<=.44);
      if(g>.34)contact++;
      if(b>.18)light++;
      if(v[i+2]>40&&v[i+1]>121&&g>0)thumb++;
    }
    assert.ok(contact>60&&light>10&&thumb>10);
    assert.deepEqual(raised,tailor({...outfit,skin:5},undefined,'welcome'));
  }
});

test('coach smile curves preserve the lip centre and keep every UV row monotone',()=>{
  for(const model of [0,1]){
    const {vertices:v}=tailor(switchModel(initialLook,model),'face')
    let u=-1,first=true,columns=[],column=0,interior=0
    for(let i=0;i<v.length;i+=stride){
      if(v[i+11]%16!==1)continue
      const x=v[i+9],y=v[i+10]
      if(x===0){
        if(!first)assert.equal(u,1)
        first=false
        column=0
        u=-1
      }
      assert.ok(x>u&&x<=1&&y>=0&&y<=1)
      if(columns[column]!=null)assert.ok(y>columns[column])
      columns[column++]=y
      u=x
      if(x===.5&&y>.70&&y<.83)interior++
    }
    assert.ok(interior>=7)
    assert.ok(columns.length>72&&columns.every(y=>y===1))
  }
})

test('each studio mesh owns its exact-size buffers across catalogue, sprint and full renders',()=>{
  const kit={...switchModel(initialLook,1),top:3,legs:4,hair:5,shoes:3};
  const prior=tailor(kit,undefined,'welcome');
  const first=prior.vertices.slice();
  const triangles=prior.indices.slice();
  for(const [sample,stance] of [[undefined,'idle'],['face','sprint'],['face','idle'],['top'],['legs'],['shoes']]){
    const {vertices,indices}=tailor(kit,sample,stance);
    assert.ok(vertices instanceof Float32Array && indices instanceof Uint16Array);
    for(const data of [vertices,indices]){
      assert.equal(data.byteOffset,0);
      assert.equal(data.byteLength,data.buffer.byteLength);
      assert.notEqual(data.buffer,prior.vertices.buffer);
      assert.notEqual(data.buffer,prior.indices.buffer);
    }
    assert.ok(indices.length>0&&indices.length%3===0);
    assert.ok(indices.every(i=>i<vertices.length/stride));
  }
  assert.deepEqual(prior.vertices,first);
  assert.deepEqual(prior.indices,triangles);
})

test('the athletic neck joins below the jaw without changing the skull when switching builds',()=>{
  for(const model of [0,1]){
    let last=0,skull=null
    for(const build of choices.build.keys()){
      const look={...switchModel(initialLook,model),build}
      const {vertices:v}=tailor(look,'face')
      const xs=[],ys=[],neck=[]
      for(let i=0;i<v.length;i+=stride){
        const y=v[i+1],tag=v[i+11]
        if(tag===33){xs.push(v[i]);ys.push(y)}
        if(tag===24&&y>152.55&&y<154.42)neck.push(v[i])
      }
      const width=Math.max(...xs)-Math.min(...xs)
      const height=Math.max(...ys)-Math.min(...ys)
      const breadth=Math.max(...neck)-Math.min(...neck)
      skull??=width
      assert.equal(width,skull)
      assert.ok(width/height>.69&&width/height<.745)
      assert.ok(breadth>last&&breadth/width>.55&&breadth/width<.84)
      last=breadth
    }
  }
})

test('both Street Hoodie waistbands follow the hip with a lower centre front across builds',()=>{
  for(const model of [0,1])for(const build of choices.build.keys()){
    const look={...switchModel(initialLook,model),top:3,legs:3,build}
    const {vertices:v}=tailor(look,'top')
    let front=-Infinity,left=-Infinity,right=-Infinity,reach=0
    for(let i=0;i<v.length;i+=stride){
      if(v[i+11]!==0||v[i+1]<92||v[i+1]>104)continue
      const x=v[i]-1.5,y=v[i+1],z=v[i+2]
      if(Math.abs(x)<2&&z>7)front=Math.max(front,y)
      if(Math.abs(z)<2){
        if(x<-12)left=Math.max(left,y)
        if(x>12)right=Math.max(right,y)
        reach=Math.max(reach,Math.abs(x))
      }
    }
    assert.ok(front>97&&left>front+.5&&right>front+.5)
    assert.ok(reach>16&&reach<19)
  }
})
