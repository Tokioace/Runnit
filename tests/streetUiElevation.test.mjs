import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { decodeHeight, loadTerrain, planTerrain, terrainProfile } from '../src/street/ui/terrain.ts';

test('terrain samples remain bounded and only integer tile keys leave the device', () => {
  for (const route of [
    [[0,0],[.44,0]], [[0,84],[4,84]], [[179.999,0],[-179.999,0]],
    [[0,0],[.001,0],[.001,.001],[0,0]],
    Array.from({length:2048},(_,i)=>[i*.00015,0]),
  ]) {
    const { tiles } = planTerrain(route);
    assert.ok(tiles.size > 0 && tiles.size <= 8);
    const indices = [];
    for (const [key,pixels] of tiles) {
      assert.match(key,/^\d+\/\d+\/\d+$/);
      const [z,x,y] = key.split('/').map(Number);
      assert.ok(z<=13 && x<2**z && y<2**z);
      for (const {index,offset} of pixels) {
        assert.ok(offset>=0 && offset<256*256*4 && offset%4===0);
        indices.push(index);
      }
    }
    assert.ok(indices.length<=257);
    assert.deepEqual(indices.sort((a,b)=>a-b),Array.from({length:indices.length},(_,i)=>i));
  }
});

test('both endpoints and mid-route bends are sampled, neighboring pixels share one request', () => {
  const {tiles,length} = planTerrain([[0,0],[.001,0],[.001,-.001]]);
  assert.ok(length>220 && length<225);
  assert.deepEqual([...tiles.keys()],['13/4096/4096']);
  const pixels = Array.from(tiles.values())[0];
  assert.equal(pixels[0].offset,0);
  assert.ok(pixels[3].offset>0 && pixels[3].offset<256*4);
  assert.ok(pixels.at(-1).offset>256*4);
});

test('malformed, incomplete, duplicate, short and excessive routes never schedule tiles', () => {
  assert.throws(()=>planTerrain(Array.from({length:2049},(_,i)=>[i*.00015,0])));
  for (const route of [[],[[0,0]],[[0,0],[0,0]],[[0,0],[NaN,0]],[[0,0],[.0001,0]],[[0,0],[.5,0]]])
    assert.throws(()=>planTerrain(route));
});

test('decode signed Terrarium fractions, fail closed for empty or transparent pixels', () => {
  assert.equal(decodeHeight(Uint8ClampedArray.of(128,12,128,255),0),12.5);
  assert.equal(decodeHeight(Uint8ClampedArray.of(127,255,128,255),0),-.5);
  assert.throws(()=>decodeHeight(Uint8ClampedArray.of(128,12,128,0),0));
  assert.throws(()=>decodeHeight(Uint8ClampedArray.of(0,0,0,255),0));
});

test('profile preserves endpoints, separates ascent and descent, rejects missing samples', () => {
  assert.deepEqual(terrainProfile([10,14,18,14,10],100),{
    heights:[10,14,16,14,10],min:10,max:16,ascent:6,descent:6,length:100,
  });
  assert.equal(terrainProfile([-20,-17,-14],50).ascent,6);
  assert.throws(()=>terrainProfile([100,NaN,30],50));
});

// No actual AWS requests or image decoder. The header is checked in production
// before the mock bitmap is created, and only the canvas supplies height bytes.
const route = [[0,0],[.1,0]];
function tile() {
  const data = new DataView(new ArrayBuffer(24));
  [0x89504e47,0x0d0a1a0a,13,0x49484452,256,256].forEach((v,i)=>data.setUint32(i*4,v));
  return new Response(data.buffer);
}
function fakeBrowser(t, fetchTile=tile) {
  const fetch = t.mock.method(globalThis,'fetch',fetchTile);
  const close = t.mock.fn();
  const drawImage = t.mock.fn();
  const bitmap = {width:256,height:256,close};
  const decode = t.mock.fn(async()=>bitmap);
  const data = new Uint8ClampedArray(256*256*4);
  for (let i=0;i<data.length;i+=4) data.set([128,12,0,255],i);
  const createElement = t.mock.fn(()=>({
    getContext:()=>({clearRect(){},drawImage,getImageData:()=>({data})}),
  }));
  for (const [name,value] of Object.entries({createImageBitmap:decode, document:{createElement}})) {
    const original = Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>original ? Object.defineProperty(globalThis,name,original) : delete globalThis[name]);
  }
  return {fetch,bitmap,decode,drawImage,close,createElement};
}

test('expired account and pre-cancelled preview stop before canvas or AWS', async t=>{
  const {createElement,fetch} = fakeBrowser(t);
  await assert.rejects(loadTerrain(route,new AbortController().signal,AbortSignal.abort()));
  await assert.rejects(loadTerrain(route,AbortSignal.abort()));
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(createElement.mock.callCount(),0);
});

test('account and guest preview request only coarse tile IDs once, without credentials or storage', async t=>{
  const {fetch,close,createElement} = fakeBrowser(t);
  const keys = [...planTerrain(route).tiles.keys()];
  assert.ok(keys.length>1);
  const session = new AbortController().signal;
  const parent = new AbortController().signal;
  for (const owner of [session,undefined]) {
    fetch.mock.resetCalls();
    const profile = await loadTerrain(route,parent,owner);
    assert.equal(profile.min,12);
    assert.equal(profile.max,12);
    assert.equal(fetch.mock.callCount(),keys.length);
    fetch.mock.calls.forEach(({arguments:[url,{signal,...options}]},index)=>{
      assert.equal(url,'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+keys[index]+'.png');
      assert.equal(signal.aborted,false);
      assert.deepEqual(options,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'});
    });
    assert.equal(getEventListeners(session,'abort').length,0);
    assert.equal(getEventListeners(parent,'abort').length,0);
  }
  assert.equal(close.mock.callCount(),2*keys.length);
  assert.equal(createElement.mock.callCount(),2);
});

test('logout closes even a late bitmap and prevents subsequent tile requests', async t=>{
  const {fetch,decode,bitmap,close,drawImage} = fakeBrowser(t);
  const session = new AbortController();
  const started = Promise.withResolvers();
  const pending = Promise.withResolvers();
  decode.mock.mockImplementation(()=>{ started.resolve(); return pending.promise; });
  const result = loadTerrain(route,new AbortController().signal,session.signal);
  await started.promise;
  session.abort();
  await assert.rejects(result,/aborted/);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted,true);
  pending.resolve(bitmap);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(close.mock.callCount(),1);
  assert.equal(drawImage.mock.callCount(),0);
  assert.equal(fetch.mock.callCount(),1);
});

test('closing a preview cancels a stalled response even if fetch ignores abort', async t=>{
  const cancel = t.mock.fn();
  const started = Promise.withResolvers();
  const {fetch,decode} = fakeBrowser(t,()=>new Response(new ReadableStream({
    pull(){started.resolve();},cancel,
  })));
  const parent = new AbortController();
  const session = new AbortController();
  const result = loadTerrain(route,parent.signal,session.signal);
  await started.promise;
  await new Promise(resolve=>setImmediate(resolve));
  parent.abort();
  await assert.rejects(result,/aborted/);
  assert.equal(cancel.mock.callCount(),1);
  assert.equal(decode.mock.callCount(),0);
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(getEventListeners(session.signal,'abort').length,0);
});

test('oversized declared and chunked tiles are cancelled before decode or further requests', async t=>{
  const cancel = t.mock.fn();
  const {fetch,decode} = fakeBrowser(t,()=>{
    const headers = cancel.mock.callCount() ? {} : {'content-length':'1048577'};
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(1024*1024));
        controller.enqueue(Uint8Array.of(1));
      },cancel,
    }),{headers});
  });
  await assert.rejects(loadTerrain(route,new AbortController().signal),/nicht verfügbar/);
  await assert.rejects(loadTerrain(route,new AbortController().signal),/zu groß/);
  assert.equal(cancel.mock.callCount(),2);
  assert.equal(fetch.mock.callCount(),2);
  assert.equal(decode.mock.callCount(),0);
});
