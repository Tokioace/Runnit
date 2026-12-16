import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { initialLook } from '../src/street/motion/settings.ts';
import { tiles } from '../src/street/motion/studio/garments.ts';

const studio=new URL('../src/street/motion/studio/',import.meta.url);
const hooks=registerHooks({
  resolve(id,context,next){
    if(context.parentURL?.startsWith(studio.href)&&['./mesh','./garments','../settings'].includes(id)){
      return next(id+'.ts',context);
    }
    return next(id,context);
  }
});
const { renderer }=await import(new URL('renderer.ts',studio));
const { palette, tailor }=await import(new URL('mesh.ts',studio));
hooks.deregister();

// Record the actual array references supplied to WebGL. Rasterisation and
// final pixels are covered separately by the browser palette check.
function surface(t){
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
  const gl=stub({
    createProgram:()=>({}),createShader:()=>({}),getProgramParameter:()=>true,
    createVertexArray:()=>({}),createTexture:()=>({}),
    createBuffer(){const buffer={};buffers.push(buffer);return buffer;},
    deleteBuffer(buffer){buffers.splice(buffers.indexOf(buffer),1);},
    bufferData(_target,array){uploads.push(array);},
    uniform3fv(_location,values){colours=values.slice();},
    texSubImage2D(_target,_level,x,y){painted.push([x,y]);},
  });
  const device=renderer({getContext:()=>gl});
  function fit(look){
    uploads.length=painted.length=0;
    device.fit(look);
    assert.deepEqual(colours,palette(look));
    assert.equal(buffers.length,2);
    return uploads.slice();
  }
  return {fit,painted,buffers,device,uploads};
}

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
