import test from 'node:test';
import assert from 'node:assert/strict';
import { bindReplay } from '../scripts/ue5/skin.mjs';

function sample() {
  const model = {
    positions: new Float32Array([1, 2, 3, 4, 5, 6, 1, 2, 3]),
    normals: new Float32Array([0, 1, 0, 1, 0, 0, 0, 1, 0]),
    // Two copies of the first point represent a split texture seam.
    sourceIndex: new Uint16Array([2, 0, 2]),
  };
  const bone = (rotation, translation) => ({
    rotations: new Float32Array([...rotation, 0, 0, 0, 1]),
    translations: new Float32Array([...translation, 0, 0, 0]),
  });
  const rig = {
    times: new Float32Array([0, .5]),
    bones: [
      bone([0, 0, .5, Math.sqrt(.75)], [1, 2, -3]), // +60° around Z
      bone([.5, .5, .5, .5], [-2, 1, 4]), // X → Y → Z → X
    ],
    jointForVertex: new Uint16Array([0, 0, 1]),
  };
  return { model, rig };
}

function close(actual, expected) {
  assert.equal(actual.length, expected.length);
  expected.forEach((value, i) => assert.ok(Math.abs(actual[i] - value) < 1e-6, 'component ' + i));
}

test('replay binds split vertices in frame zero with absolute joint positions and rotated normals', () => {
  const { model, rig } = sample();
  const before = structuredClone({ model, rig });
  const { positions, normals, jointIndices, inverseBind } = bindReplay(model, rig);
  assert.deepEqual({ model, rig }, before);
  assert.deepEqual(jointIndices, new Uint16Array([1, 0, 1]));
  assert.ok([positions, normals, inverseBind].every(a => a instanceof Float32Array));
  const s = Math.sqrt(.75);
  close(positions, [1, 2, 6, 3-5*s, 4.5+4*s, 3, 1, 2, 6]);
  close(normals, [0, 0, 1, .5, s, 0, 0, 0, 1]);
  assert.equal(inverseBind.length, 32);

  // The second frame is identity. A glTF reader applying each column-major
  // inverse must recover the source offsets, with w=0 for directions.
  for (const [vertex, joint] of jointIndices.entries()) {
    const m = joint * 16, p = vertex * 3;
    function transform(values, w) {
      return [0, 1, 2, 3].map(k =>
        inverseBind[m+k]*values[p] + inverseBind[m+4+k]*values[p+1] +
        inverseBind[m+8+k]*values[p+2] + inverseBind[m+12+k]*w);
    }
    close(transform(positions, 1), [...model.positions.subarray(p, p+3), 1]);
    close(transform(normals, 0), [...model.normals.subarray(p, p+3), 0]);
  }
});

test('replay rejects missing joint mappings and invalid bind transforms', () => {
  const { model, rig } = sample();
  assert.throws(() => bindReplay(model, { ...rig, jointForVertex: new Uint16Array(1) }), /joint/);
  rig.jointForVertex[2] = rig.bones.length;
  assert.throws(() => bindReplay(model, rig), /joint/);
  rig.jointForVertex[2] = 1;
  rig.bones[0].translations[1] = Infinity;
  assert.throws(() => bindReplay(model, rig), /translation/);
  rig.bones[0].translations[1] = 2;
  rig.bones[1].rotations.fill(0);
  assert.throws(() => bindReplay(model, rig), /rotation/);
});
