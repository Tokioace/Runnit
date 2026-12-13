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

test('the most detailed clothing and hair fit the shared 16-bit index buffer', () => {
  const outfit = {...switchModel(initialLook,1), top:3, legs:0, shoes:3, accessory:0};
  for (const hair of choices.hair.keys()) {
    const {vertices,indices} = tailor({...outfit, hair});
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
