import test from 'node:test';
import assert from 'node:assert/strict';
import { creatorGeometry } from '../scripts/ue5/creator.mjs';
import { initialLook, switchModel, coachLooks } from '../src/street/motion/settings.ts';

// The exporter has loaded the same Studio module used by the app.
const { tailor, stride } = await import('../src/street/motion/studio/mesh.ts');
const names = ['Trim', 'Face', 'Chest', 'Sleeves', 'Trousers', 'Visor', 'Metal', 'Hair', 'Skin', null, 'Shoes', 'Stubble'];
// Upper-left and lower-right texel coordinates after the Studio edge inset.
const atlas = {
  Face: [.002, .002, .498, .498],
  Chest: [.502, .002, .998, .498],
  Sleeves: [.002, .502, .498, .998],
  Trousers: [.502, .5015, .998, .8735],
  Shoes: [.507, .87675, .993, .99825],
};

for (const model of [0, 1]) {
  test('Creator silhouette ' + model + ' retains Studio positions, topology and material UVs in glTF metres', () => {
    const look = switchModel(initialLook, model);
    const { positions, normals, uv, colors, groups } = creatorGeometry(look);
    const count = positions.length / 3;
    assert.ok(count > 40000 && count <= 65535);
    for (const attr of [positions, normals, uv, colors]) {
      assert.ok(attr instanceof Float32Array && attr.every(Number.isFinite));
      assert.equal(attr.length, count * (attr === uv ? 2 : 3));
    }
    assert.ok(colors.every(x => x >= 0 && x <= 1));
    assert.ok(uv.every(x => x >= 0 && x <= 1));
    for (let i = 0; i < normals.length; i += 3) {
      assert.ok(Math.abs(Math.hypot(normals[i], normals[i + 1], normals[i + 2]) - 1) < 1e-6);
    }
    const touched = new Set();
    const byName = new Map(groups.map(g => [g.name, g]));
    assert.equal(byName.size, groups.length);
    for (const g of groups) {
      assert.ok(g.indices instanceof Uint16Array && g.indices.length > 0 && g.indices.length % 3 === 0);
      assert.ok(g.indices.every(i => i < count));
      for (const factor of [g.metallic, g.roughness]) assert.ok(factor >= 0 && factor <= 1);
      assert.equal(g.textured, Boolean(atlas[g.name]));
      for (const i of g.indices) touched.add(i);
      if (!g.textured) continue;
      const [left, top, right, bottom] = atlas[g.name];
      let uMin = 1, vMin = 1, uMax = 0, vMax = 0;
      for (const i of g.indices) {
        assert.ok(colors[3*i] === 1 && colors[3*i+1] === 1 && colors[3*i+2] === 1);
        uMin = Math.min(uMin, uv[2*i]);
        uMax = Math.max(uMax, uv[2*i]);
        vMin = Math.min(vMin, uv[2*i+1]);
        vMax = Math.max(vMax, uv[2*i+1]);
      }
      assert.deepEqual([uMin, vMin, uMax, vMax], [left, top, right, bottom].map(Math.fround), g.name);
    }
    assert.equal(touched.size, count);

    // Compare every retained triangle in its original winding, including
    // mirrored limbs. The floor and zero-area cap triangles must be absent.
    const { vertices, indices } = tailor(look);
    const cursor = new Uint32Array(names.length);
    const pos = (i, k) => Math.fround(vertices[indices[i] * stride + k] / 100);
    for (let i = 0; i < indices.length; i += 3) {
      const finish = vertices[indices[i] * stride + 11] % 16;
      if (finish === 9) continue;
      const x = pos(i+1, 0) - pos(i, 0), y = pos(i+1, 1) - pos(i, 1), z = pos(i+1, 2) - pos(i, 2);
      const u = pos(i+2, 0) - pos(i, 0), v = pos(i+2, 1) - pos(i, 1), w = pos(i+2, 2) - pos(i, 2);
      if (x*v === u*y && y*w === z*v && z*u === x*w) continue;
      const group = byName.get(names[finish]);
      for (let j = i; j < i + 3; j++) {
        const dest = group.indices[cursor[finish]++];
        for (let k = 0; k < 3; k++) assert.equal(positions[dest * 3 + k], pos(j, k));
        const src = indices[j] * stride;
        if (group.textured && vertices[src + 10] === 0) {
          assert.equal(uv[dest * 2 + 1], Math.fround(atlas[group.name][1]), 'top-left atlas origin');
        }
        for (let k = 0; k < 3; k++) {
          const n = vertices[src + 3 + k];
          if (n !== 0) assert.ok(Math.abs(normals[dest * 3 + k] - n) < 1e-6);
        }
      }
    }
    for (const g of groups) assert.equal(g.indices.length, cursor[names.indexOf(g.name)]);
  });
}

test('Creator bakes linear skin and visor dyes without changing the cut', () => {
  const changed = creatorGeometry({ ...initialLook, accent: 3, skin: 5 });
  const base = creatorGeometry(initialLook);
  const lens = base.groups.find(group=>group.name==='Visor').indices;
  assert.ok(lens.every(i=>base.colors[3*i+2]>base.colors[3*i+1]));
  assert.ok(new Set(lens.map(i=>Math.round(base.colors[3*i+2]*255))).size>3);
  assert.deepEqual(changed.positions, base.positions);
  assert.deepEqual(changed.uv, base.uv);
  for (const [name, rgb] of [['Skin', [59, 33, 31]], ['Visor', [251, 27, 205]]]) {
    const i = changed.groups.find(g => g.name === name).indices[0];
    for (let k = 0; k < 3; k++) {
      const linear = ((rgb[k] / 255 + .055) / 1.055) ** 2.4;
      assert.ok(Math.abs(changed.colors[3*i+k] - linear) < 1e-6, name);
    }
  }
  assert.throws(() => creatorGeometry({ ...initialLook, top: -1 }), /top/);
});

test('both coach exports carry the extended hand in metres and reject unsupported poses',()=>{
  assert.throws(()=>creatorGeometry(initialLook,'welcome'),RangeError)
  assert.throws(()=>creatorGeometry(coachLooks.Zak,'unknown'),RangeError)
  for(const look of Object.values(coachLooks)){
    const {positions,normals,groups,colors}=creatorGeometry(look,'welcome')
    assert.ok(positions.every(Number.isFinite)&&normals.every(Number.isFinite))
    assert.ok(groups.some(group=>group.name==='Visor'))
    let hand=0
    for(let i=0;i<positions.length;i+=3){
      if(positions[i]<0&&positions[i+1]>1.08&&positions[i+1]<1.35&&positions[i+2]>.41)hand++
    }
    assert.ok(hand>100)
    const arm=groups.find(group=>group.name==='Skin').indices.filter(i=>positions[3*i+2]>.41)
    assert.ok(new Set(arm.map(i=>Math.round(colors[3*i]*255))).size>=5)
  }
})
