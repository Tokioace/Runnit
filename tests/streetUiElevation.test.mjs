import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeHeight, planTerrain, terrainProfile } from '../src/street/ui/terrain.ts';

test('terrain samples remain bounded and only integer tile keys leave the device', () => {
  for (const route of [
    [[0,0],[.44,0]], [[0,84],[4,84]], [[179.999,0],[-179.999,0]],
    [[0,0],[.001,0],[.001,.001],[0,0]],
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
