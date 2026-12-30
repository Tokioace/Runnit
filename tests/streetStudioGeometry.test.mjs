import {readFileSync} from 'node:fs';
import {athleteModel,headModel} from '../src/street/motion/studio/athleteModel.ts';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { choices,coachLooks,initialLook } from '../src/street/motion/settings.ts';
import { tiles } from '../src/street/motion/studio/garments.ts';
import { teamLook } from '../src/street/motion/studio/teamLook.ts';
import { fitBody } from '../src/street/motion/studio/fitBody.ts';

const studio=new URL('../src/street/motion/studio/',import.meta.url);
const catalogue=new URL('useCatalogue.ts',studio);
const hooks=registerHooks({
  resolve(id,context,next){
    if(context.parentURL?.startsWith(studio.href)&&['./mesh','./garments','../settings'].includes(id)){
      return next(id+'.ts',context);
    }
    return next(id,context);
  },
  load(url,context,next){
    const loaded=next(url,context);
    // Expose the internal cache key only during this test.
    if(url!==catalogue.href)return loaded;
    return {...loaded,source:Buffer.from(loaded.source).toString('utf8')+'\nexport {photoKey};'};
  }
});
const {photoKey}=await import(catalogue);
const { renderer,frameFor,turningLens,studioAngle,welcomeTilt }=await import(new URL('renderer.ts',studio));
const { palette, poseStudy, relaxedArm, tailor }=await import(new URL('mesh.ts',studio));
hooks.deregister();

test('portrait thumbnails distinguish neck builds and visible shoulder fabric',()=>{
  for(const look of [coachLooks.Zak,coachLooks.Zoe]){
    for(const field of ['face','hair','accessory']){
      const key=next=>photoKey(field,next,look[field]);
      const keys=[0,1,2].map(build=>key({...look,build}));
      assert.equal(new Set(keys).size,3,field);
      assert.notEqual(key({...look,fabric:look.fabric===0?1:0}),key(look));
    }
  }
});

test('team portrait tiles never reuse a stale garment or palette',()=>{
  for(const model of [0,1]){
    const team=teamLook(model,false);
    for(const field of ['face','hair','accessory']){
      const key=look=>photoKey(field,look,team[field]);
      for(const color of ['skin','tint','fabric','accent']){
        assert.notEqual(key(team),key({...team,[color]:(team[color]+1)%6}));
      }
      assert.notEqual(key(team),key({...team,top:3}));
      if(field==='accessory'||field==='face')assert.equal(key(team),key({...team,accessory:1}));
      else assert.notEqual(key(team),key({...team,accessory:1}));
    }
  }
});

test('both athletes cache the seven catalogue categories by the exact candidate outfit',()=>{
  const all=new Set();
  for(const look of [teamLook(0,false),teamLook(1,false)]){
    for(const field of ['face','hair','accessory','build','top','legs','shoes']){
      for(const index of choices[field].keys()){
        const key=photoKey(field,look,index);
        assert.equal(all.has(key),false,field+' '+index);
        all.add(key);
        for(const part of Object.keys(choices)){
          const next={...look,[part]:(look[part]+1)%choices[part].length};
          const overridden=part===field||(field==='face'&&part==='accessory');
          assert.equal(photoKey(field,next,index)===key,overridden,field+' '+part);
        }
      }
    }
  }
});

// Record the actual array references supplied to WebGL. Rasterisation and
// final pixels are covered separately by the browser palette check.
function surface(t,portraitsReady=true,heads,reference){
  const noop=()=>{};
  const stub=methods=>new Proxy(methods,{get:(target,key)=>target[key]??noop});
  const ctx=stub({createLinearGradient:()=>stub({}),createRadialGradient:()=>stub({})});
  const pattern={getContext:()=>ctx};
  ctx.canvas=pattern;
  globalThis.document={createElement:()=>pattern};
  globalThis.Path2D=class {};
  t.after(()=>{delete globalThis.document;delete globalThis.Path2D;});
  const uploads=[],painted=[],buffers=[];
  let colours;
  const lids=[];
  const gl=stub({
    createProgram:()=>({}),createShader:()=>({}),getProgramParameter:()=>true,
    createVertexArray:()=>({}),createTexture:()=>({}),
    createBuffer(){const buffer={};buffers.push(buffer);return buffer;},
    deleteBuffer(buffer){buffers.splice(buffers.indexOf(buffer),1);},
    bufferData(_target,array){uploads.push(array);},
    getUniformLocation:(_program,key)=>key,
    uniform1f(key,value){if(key==='closing')lids.push(value);},
    uniform3fv(_location,values){colours=values.slice();},
    texSubImage2D(_target,_level,x,y){painted.push([x,y]);},
  });
  const device=renderer({getContext:()=>gl},portraitsReady,false,reference,heads);
  function fit(look){
    uploads.length=painted.length=0;
    device.fit(look);
    assert.deepEqual(colours,palette(look));
    assert.equal(buffers.length,2);
    return uploads.slice();
  }
  return {fit,painted,buffers,device,uploads,lids,gl};
}

test('a context loss before or during capture cannot publish an empty cached portrait',t=>{
  const {fit,gl,device}=surface(t);
  fit(initialLook);
  let lost=true,draws=0;
  gl.isContextLost=()=>lost;
  const ctx={clearRect(){},drawImage(){draws++;lost=true;}};
  const capture=()=>device.copy({width:160,height:160,getContext:()=>ctx},'portrait',-.44);
  assert.throws(capture,/Studio image unavailable/);
  assert.equal(draws,0);
  lost=false;
  assert.throws(capture,/Studio image unavailable/);
  assert.equal(draws,1);
  device.dispose();
});

test('Creator comparison reuses both live cuts, refreshes the atlas and evicts the older cut',t=>{
  const {fit,painted,buffers,device}=surface(t);
  const a={...initialLook,hair:1,top:3,legs:4,shoes:3};
  const b={...a,top:4,legs:2,accessory:5,accent:1,fabric:1};
  const first=fit(a);
  const second=fit(b);
  const recoloured={...a,skin:3,tint:2,accent:3,fabric:4};
  const back=fit(recoloured);
  const fresh=tailor(recoloured);
  assert.deepEqual(back,[fresh.vertices,fresh.indices]);
  assert.equal(back[0],first[0]);
  assert.equal(back[1],first[1]);
  assert.deepEqual(painted,Object.values(tiles));
  assert.deepEqual(fit({...recoloured,tint:4}),[]);
  assert.deepEqual(painted,[tiles.head]);
  const again=fit(b);
  assert.equal(again[0],second[0]);
  assert.equal(again[1],second[1]);
  assert.deepEqual(fit({...b,fabric:0}),[]);
  assert.deepEqual(painted,[tiles.chest,tiles.sleeves,tiles.lower]);
  fit({...a,hair:4});
  assert.equal(fit(b)[0],second[0]);
  assert.notEqual(fit(a)[0],first[0]);
  device.dispose();
  assert.equal(buffers.length,0);
});

// Optional local CPU sample with stubbed graphics calls. Do not infer frame
// rate or iPhone memory from this. Run with --expose-gc for retained bytes.
if(process.env.STREET_QA_FIT==='1')test('local Creator comparison sample',async t=>{
  const {collection}=await import('../src/street/motion/studio/collection.ts');
  const {fit,device,uploads}=surface(t);
  const a={...initialLook,hair:1,top:3,legs:4,shoes:3};
  const b={...a,...collection[0].outfit};
  const bytes=()=>{globalThis.gc?.();return process.memoryUsage().arrayBuffers;};
  const start=bytes(),samples=[];
  for(let i=0;i<34;i++){
    const before=performance.now();
    fit(i%2?a:b);
    if(i>=4)samples.push(performance.now()-before);
  }
  uploads.length=0;
  const retained=bytes()-start;
  device.dispose();
  const after=bytes()-start;
  samples.sort((x,y)=>x-y);
  t.diagnostic(JSON.stringify({medianMs:(samples[14]+samples[15])/2,p90Ms:samples[26],
    ...(globalThis.gc?{retained,after}:{})}));
});


test('the live portrait blinks without uploading another mesh and snapshots reset the eyelids',t=>{
  const {fit,device,uploads,lids}=surface(t);
  fit(initialLook);
  uploads.length=0;
  const lens=frameFor('portrait',.78);
  for(const time of [0,3.2,3.24,3.28,3.34,3.44,7.79,11.19,13,16.29]){
    device.preview(lens,-.39,time,false,true);
  }
  assert.equal(lids[0],0);
  assert.equal(lids[1],0);
  assert.ok(lids[2]>0&&lids[2]<1);
  assert.equal(lids[3],1);
  assert.ok(lids[4]>0&&lids[4]<1);
  assert.deepEqual(lids.slice(5),[0,1,1,0,1]);
  device.copy({width:160,height:160,getContext:()=>({clearRect(){},drawImage(){}})},'portrait',-.44);
  assert.equal(lids.at(-1),0);
  assert.equal(uploads.length,0);
  device.dispose();
});

test('portrait camera keeps headroom on short phones without changing saved art framing',()=>{
  for(const ratio of [.6,.8,1,1.4,2.4]){
    const lens=frameFor('portrait',ratio);
    assert.ok(lens.y+lens.height/2>=189);
    assert.ok(lens.width>=47-1e-6);
    assert.ok(lens.y-lens.height/2<=139);
  }
  assert.deepEqual(frameFor('portrait',1,true),{x:0,y:162.6,height:51,width:51,distance:149});
});

test('a missing portrait keeps the painted eyes still',t=>{
  const {fit,device,lids}=surface(t,false);
  fit(initialLook);
  device.preview(frameFor('portrait',.75),-.39,3.28,false,true);
  assert.deepEqual(lids,[0]);
  device.dispose();
});

test('a model-only hoodie switch refreshes the pocket, shoulder transfers and sleeve cuffs',t=>{
  const {fit,painted,device}=surface(t);
  const hoodie={...initialLook,top:3,fabric:3,accent:1};
  fit(hoodie);
  for(const model of [1,0]){
    fit({...hoodie,model});
    assert.deepEqual(painted,[tiles.head,tiles.chest,tiles.sleeves]);
  }
  fit({...hoodie,top:0});
  fit({...hoodie,top:0,model:1});
  assert.deepEqual(painted,[tiles.head]);
  device.dispose();
});

test('a pose swap uses the same two buffers and never changes the clothing or portrait atlas',t=>{
  const {fit,device,painted,uploads}=surface(t)
  const look={...initialLook,top:3,legs:3}
  const [standing]=fit(look)
  painted.length=0
  uploads.length=0
  device.fit(look,'welcome')
  const [posing]=uploads
  assert.notEqual(standing,posing)
  assert.deepEqual(posing,tailor(look,undefined,'welcome').vertices)
  assert.deepEqual(painted,[])
  assert.equal(fit(look)[0],standing)
  assert.deepEqual(painted,[])
  device.dispose()
})

test('the welcoming hand and crown stay within the rotating lens on both models',()=>{
  const start=studioAngle('welcome')
  for(const model of [0,1]){
    const look={...initialLook,model,top:3,hair:model?5:0,build:2}
    const {vertices:v}=tailor(look,undefined,'welcome')

    const points=[]
    for(let i=0;i<v.length;i+=12){
      const joint=Math.floor(v[i+11]/16)
      if((joint===3&&v[i+2]>25)||(joint===2&&v[i+1]>172))points.push(v.subarray(i,i+3))
    }
    assert.ok(points.length>100)
    for(const aspect of [.66,.8,1.2,1.6])for(let step=0;step<=48;step++){
      const lens=frameFor('welcome',aspect)
      const yaw=start+step*Math.PI/24
      const {x,y,width,height,distance}=turningLens(lens,yaw)
      assert.ok(Math.abs(width/height-aspect)<1e-6)
      if(!step||step===48)assert.ok(Math.abs(width-lens.width)<1e-5)
      const c=Math.cos(yaw),s=Math.sin(yaw),ct=Math.cos(-welcomeTilt),st=Math.sin(-welcomeTilt)
      let extent=0
      for(const [vx,vy,vz] of points){
        const dx=c*vx+s*vz-x,dz=c*vz-s*vx
        const dy=ct*(vy-y)+st*dz, depth=ct*dz-st*(vy-y)
        const projection=distance/(distance-depth)
        if(vz>35)assert.ok(2*projection*Math.abs(dx)/width<.73,'hand clear of both rails')
        extent=Math.max(extent,2*projection*Math.max(Math.abs(dx)/width,Math.abs(dy)/height))
      }
      assert.ok(extent<1,'model '+model+' step '+step+' extent '+extent)
    }
  }
})

test('a refused shader allocation releases only the program created before it',()=>{
  const program={},released=[]
  const gl={createProgram:()=>program,createShader:()=>null,deleteProgram:p=>released.push(p)}
  assert.equal(renderer({getContext:()=>gl}),null)
  assert.deepEqual(released,[program])
})

test('two different pose sizes share a single seven MiB cache and evict when necessary',t=>{
  const {device,uploads}=surface(t)
  function take(legs,pose){
    uploads.length=0
    device.fit({...initialLook,top:3,model:1,face:1,hair:5,shoes:3,legs},pose)
    assert.equal(uploads.length,2)
    return {data:uploads[0],size:uploads[0].byteLength+uploads[1].byteLength}
  }
  const budget=7*1024*1024
  const raised=take(3,'welcome')
  const resting=take(3,'idle')
  assert.notEqual(raised.size,resting.size)
  assert.ok(raised.size+resting.size<=budget)
  assert.equal(take(3,'welcome').data,raised.data)
  const cargo=take(4,'welcome')
  assert.ok(cargo.size+take(4,'idle').size>budget)
  assert.notEqual(take(4,'welcome').data,cargo.data)
  device.dispose()
})

const heads=['zak','zoe'].map((name,id)=>headModel(new Uint8Array(readFileSync(new URL('../public/street/athletes/'+name+'-head.bin',import.meta.url))).buffer,id));
function countHead(v){
  let count=0;
  for(let i=11;i<v.length;i+=12)if(v[i]===45)count++;
  return count;
}

test('live Creator keeps the selected skull across palette edits and falls back independently',t=>{
  const {fit,device}=surface(t,true,[undefined,heads[1]]);
  const look={...initialLook,model:1};
  assert.ok(countHead(fit(look)[0])>4400);
  assert.deepEqual(fit({...look,skin:5}),[]);
  assert.equal(countHead(fit(initialLook)[0]),0);
  device.dispose();
  const fallback=surface(t,false,heads);
  assert.equal(countHead(fallback.fit(look)[0]),0);
  fallback.device.dispose();
});

test('switching models keeps blinks and fitted geometry tied to the same decoded portrait',t=>{
  for(const available of [0,1]){
    const ready=[available===0,available===1];
    const {fit,device,lids}=surface(t,ready,heads);
    ready.fill(true);
    for(const model of [available,1-available,available]){
      assert.equal(countHead(fit({...initialLook,model})[0])>4400,model===available);
      assert.equal(device.hasFittedHead(model),model===available);
      device.preview(frameFor('portrait',.8),0,3.30,false,true);
    }
    assert.deepEqual(lids,[1,0,1]);
    device.dispose();
  }
});

test('fitted heads stay on the moving joint across cuts, hair, accessories and coach poses',()=>{
  for(const [model,head] of heads.entries()){
    const snapshot=structuredClone(head);
    for(let face=0;face<3;face++)for(let hair=0;hair<7;hair++){
      const look={...initialLook,model,face,hair,top:3,accessory:(hair+face)%8,build:hair%3};
      const pose=hair%2?'welcome':'idle';
      const {vertices:v,indices,shoe,opticsCount}=tailor(look,undefined,pose,head);
      assert.ok(countHead(v)>4400);
      assert.equal(countHead(tailor(look,'face','idle',head).vertices),countHead(v));
      assert.ok(v.length/12<=65535&&indices.every(i=>i<v.length/12));
      assert.ok(v.every(Number.isFinite));
      assert.ok(shoe.first+shoe.count<=indices.length);
      assert.equal(opticsCount>0,[0,5,6,7].includes(look.accessory));
    }
    assert.deepEqual(head,snapshot);
  }
});

test('Sprint and Alpine wrap both eyes of each fitted head at distinct depths and heights',()=>{
  for(const [model,head] of heads.entries())for(const face of choices.face.keys()){
    const shapes=[6,7].map(accessory=>{
      const look={...initialLook,model,face,accessory};
      const {vertices:v}=tailor(look,'face','sprint',head);
      const lens=[],eyes=[];
      for(let i=0;i<v.length;i+=12){
        if(v[i+11]===37)lens.push(v.subarray(i,i+3));
        // Centre of the painted iris in the portrait shader's UV coordinates.
        if(v[i+11]===45&&v[i+2]>0)eyes.push(v.subarray(i,i+12));
      }
      for(const side of [-1,1]){
        const score=p=>Math.hypot(p[9]-.5-side*.121,p[10]-.492);
        const eye=eyes.reduce((a,b)=>score(a)<score(b)?a:b);
        const strip=lens.filter(p=>Math.abs(p[0]-eye[0])<.46);
        assert.ok(strip.some(p=>p[1]<eye[1]-.5));
        assert.ok(strip.some(p=>p[1]>eye[1]+.5));
        assert.ok(strip.every(p=>p[2]>eye[2]));
      }
      const y=lens.map(p=>p[1]);
      return {height:Math.max(...y)-Math.min(...y),depth:Math.max(...lens.map(p=>p[2]))};
    });
    assert.ok(shapes[1].height>shapes[0].height+.6);
    assert.ok(shapes[1].depth>shapes[0].depth);
  }
});

test('detailed braids, cargo pockets, hood and Air Glide shoes fit a single indexed draw',()=>{
  for(const [model,head] of heads.entries())for(const stance of ['idle','welcome']){
    const look={...initialLook,model,face:model,hair:5,top:3,legs:4,shoes:3,accessory:0};
    const {vertices:v,indices}=tailor(look,undefined,stance,head);
    const count=v.length/12;
    assert.ok(count<=65535&&indices.length%3===0&&indices.every(i=>i<count));
    let lip=0;
    for(let i=0;i<v.length;i+=12){
      if(v[i+11]!==45||v[i+7]<.95)continue;
      assert.ok(Math.abs(Math.hypot(v[i+3],v[i+4],v[i+5])-1)<1e-5);
      if(Math.abs(v[i+9]-.5)<.10&&Math.abs(v[i+10]-.76)<.025)lip++;
    }
    assert.ok(lip>30);
  }
});

test('coach expressions lift both corners with a different leading cheek and clear the eye',()=>{
  for(const [id,look] of [coachLooks.Zak,coachLooks.Zoe].entries()){
    const v=tailor(look,'face','sprint',heads[id]).vertices;
    // Sample the same 320px portrait landmarks as the offline projection,
    // in centimetres before posing, regardless of vertex order.
    function landmark(u,row){
      let best=Infinity,point;
      for(let i=0;i<v.length;i+=12){
        if(v[i+11]!==45||v[i+7]<=.8)continue;
        const distance=Math.hypot(v[i+9]*512-96-u,v[i+10]*512-160-row);
        if(distance<best){best=distance;point={x:v[i],y:v[i+1]};}
      }
      assert.ok(best<6);
      return point;
    }
    const left=landmark(92,222),right=landmark(228,222),middle=landmark(160,id?225:227);
    assert.ok(left.y>middle.y&&right.y>middle.y);
    const lead=(right.y-left.y)*(id?-1:1);
    assert.ok(lead>.10&&lead<.30);
    const width=right.x-left.x;
    assert.ok(width>(id?5.7:6.2)&&width<(id?6.25:6.8));
    const clearance=landmark(188,74).y-landmark(222,92).y;
    assert.ok(clearance>(id?1.05:1.45)&&clearance<1.9);
  }
});

test('archived fixture preserves the CC0 body and shares the fitted coach smile and hair',()=>{
  for(const [id,name] of ['zak','zoe'].entries()){
    const file=new URL('../scripts/athletes/fixtures/'+name+'.bin',import.meta.url);
    const model=athleteModel(new Uint8Array(readFileSync(file)).buffer,id);
    const look=id?coachLooks.Zoe:coachLooks.Zak;
    const accessories=tailor(look,'face','gallery').vertices;
    const replay=tailor(look,'face','sprint',heads[id]).vertices;
    const v=model.vertices,before=v.slice(),lips=new Map();
    const key=(data,i)=>data[i+9]+','+data[i+10];
    poseStudy(model,look);
    let locks=0;
    for(let i=0;i<v.length;i+=12){
      if(v[i+11]===7)locks++;
      if(v[i+11]!==13||v[i+1]<150-10*id){
        for(let j=i;j<i+12;j++)assert.equal(v[j],before[j]);
      }else if(v[i+7]>.95&&Math.abs(v[i+9]-.5)<=.10&&Math.abs(v[i+10]-.76)<=.025){
        const uv=key(v,i);
        if(!lips.has(uv))lips.set(uv,[]);
        lips.get(uv).push([v[i],v[i+1]+(id?8.4:-1.6),v[i+2]-(id?4.7:5.8)]);
      }
    }
    let matched=0;
    for(let i=0;i<replay.length;i+=12){
      if(replay[i+11]!==45||replay[i+7]<=.95||Math.abs(replay[i+9]-.5)>.10||Math.abs(replay[i+10]-.76)>.025)continue;
      const points=lips.get(key(replay,i));
      assert.ok(points?.some(([x,y,z])=>Math.hypot(replay[i]-x,replay[i+1]-y,replay[i+2]-z)<.0001));
      matched++;
    }
    assert.ok(matched>30);
    assert.equal(countHead(accessories),0);
    let fibres=0;
    for(let i=11;i<accessories.length;i+=12)if(accessories[i]%16===7)fibres++;
    assert.ok(fibres>1000);
    assert.equal(locks,fibres);
  }
});

test('the archived study blinks without moving the unrigged body or replacing its buffers',t=>{
  const bytes=readFileSync(new URL('../scripts/athletes/fixtures/zoe.bin',import.meta.url));
  const model=athleteModel(new Uint8Array(bytes).buffer,1);
  poseStudy(model,coachLooks.Zoe);
  const {fit,device,gl,uploads,lids}=surface(t,true,undefined,model);
  fit(coachLooks.Zoe);
  uploads.length=0;
  const idle=[];
  gl.uniform3f=(name,...values)=>{if(name==='idle')idle.push(values);};
  for(const time of [0,3.30,0])device.preview(frameFor('portrait',.8),0,time,false,true);
  assert.deepEqual(lids,[0,1,0]);
  assert.deepEqual(idle,[[0,0,0],[0,0,0],[0,0,0]]);
  assert.equal(uploads.length,0);
  device.dispose();
});

test('the hoodie piping meets both collar edges and its shadow stops at the upper neck',()=>{
  for(const look of [coachLooks.Zak,coachLooks.Zoe])for(const build of [0,1,2]){
    const {vertices:v}=tailor({...look,build},undefined,build===1?'welcome':'idle',heads[look.model]);
    const seams=new Set(),piping=[];
    let shaded=0;
    for(let i=0;i<v.length;i+=12){
      const tag=v[i+11],y=v[i+1];
      if(tag===16&&y>143){
        const key=v[i]+','+y+','+v[i+2];
        if(v[i+6]===-2)piping.push(key);
        else seams.add(key);
      }
      if(tag===24){
        const shadow=v[i+7];
        if(y>155.4||y<120)assert.equal(shadow,0);
        if(shadow>.1&&y>149)shaded++;
      }
    }
    assert.ok(piping.length>100&&piping.every(key=>seams.has(key)));
    assert.ok(shaded>20);
    // Head-only thumbnails have no collar and may be reused across tops.
    const sample=top=>tailor({...look,build,top},'face','idle',heads[look.model]).vertices;
    assert.deepEqual(sample(3),sample(0));
  }
});

test('relaxed athlete joints follow the two reference skeletons without a step at the elbow',()=>{
  // Reference joint centres from the CC0 input after the gallery arm and
  // leg rotations, in model cm at the same 180 cm barefoot scale.
  const targets=[
    {upper:26.18,forearm:27.61,span:38.75,knee:53.08,wrist:91.87},
    {upper:26.27,forearm:23.86,span:34.8,knee:50.53,wrist:94.45},
  ];
  const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
  for(const [model,target] of targets.entries()){
    const kit={...(model?coachLooks.Zoe:coachLooks.Zak),top:1};
    const {vertices:v}=tailor(kit,undefined,'idle',heads[model]);
    let crown=0;
    for(let i=0;i<v.length;i+=12)if(v[i+11]===45)crown=Math.max(crown,v[i+1]);
    const sole=[2.9,4.6,3.6][kit.shoes],scale=180/(crown-sole);
    function fit(p,tag){
      const q=new Float32Array([...p,0,0,1,0,0,0,0,0,tag]);
      fitBody(q,kit);
      return [q[0]*scale,(q[1]-sole)*scale,q[2]*scale];
    }
    const arms=[-1,1].map(side=>{
      const centre=relaxedArm(kit,side);
      const at=y=>fit(centre(0,y,0),56);
      assert.ok(distance(at(116.99),at(117.01))<.05);
      const shoulder=at(143),elbow=at(117),wrist=at(92);
      return {shoulder,upper:distance(shoulder,elbow),forearm:distance(elbow,wrist),wrist:wrist[1]};
    });
    const mean=field=>(arms[0][field]+arms[1][field])/2;
    assert.ok(Math.abs(mean('upper')-target.upper)<1);
    assert.ok(Math.abs(mean('forearm')-target.forearm)<.9);
    assert.ok(Math.abs(mean('wrist')-target.wrist)<.8);
    assert.ok(Math.abs(arms[1].shoulder[0]-arms[0].shoulder[0]-target.span)<1);
    assert.ok(Math.abs(fit([10,49,0],8)[1]-target.knee)<.5);
    assert.equal(fit([10,10,0],8)[1],(10-sole)*scale);
  }
});

test('sleeveless shoulders roll into the upper arm and both forearms rest at comparable depth',()=>{
  for(const [model,base] of [coachLooks.Zak,coachLooks.Zoe].entries()){
    for(const top of [1,8])for(const build of [0,1,2]){
      const {vertices:v,indices}=tailor({...base,top,build},undefined,'idle',heads[model]);
      const arms=[-1,1].map(side=>{
        const heights=new Set();
        const depth=Array.from({length:6},()=>[]);
        for(let i=0;i<v.length;i+=12){
          if(v[i+11]===56&&v[i]*side>10&&v[i+1]>130)heights.add(v[i+1]);
        }
        const crown=Math.max(...heights);
        assert.ok([...heights].filter(y=>y>crown-2).length>=4);
        // Intersect the actual skin triangles at six heights. Sampling
        // equal vertex indices would miss the lower shoulder on one side.
        for(let i=0;i<indices.length;i+=3){
          const p=indices[i]*12;
          if(v[p+11]!==56||v[p]*side<10)continue;
          for(let j=0;j<3;j++){
            const a=indices[i+j]*12,b=indices[i+(j+1)%3]*12;
            const lo=v[a+1],hi=v[b+1];
            for(let h=Math.max(103,Math.ceil(lo));h<hi&&h<=108;h++){
              depth[h-103].push(v[a+2]+(v[b+2]-v[a+2])*(h-lo)/(hi-lo));
            }
          }
        }
        return depth.map(row=>{
          assert.ok(row.length>=3);
          return (Math.min(...row)+Math.max(...row))/2;
        });
      });
      assert.ok(arms[0].every((z,i)=>Math.abs(z-arms[1][i])<1));
    }
  }
});
