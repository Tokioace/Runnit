import assert from 'node:assert/strict';

// Replay points are local to one joint. glTF stores them together in mesh
// space, then maps each back into joint space before applying the next pose.
export function bindReplay(model, rig) {
  const { sourceIndex } = model;
  const { bones, jointForVertex } = rig;
  assert.ok(bones.length > 0 && bones.length <= 65536);
  assert.equal(model.positions.length, sourceIndex.length * 3);
  assert.equal(model.normals.length, model.positions.length);
  const inverseBind = new Float32Array(16 * bones.length);
  for (const [i, bone] of bones.entries()) {
    const [x, y, z, w] = bone.rotations;
    const [tx, ty, tz] = bone.translations;
    const norm = x*x + y*y + z*z + w*w;
    assert.ok(Math.abs(norm - 1) < 1e-5, 'Invalid replay bind rotation');
    assert.ok([tx, ty, tz].every(Number.isFinite), 'Invalid replay bind translation');
    const s = 2 / norm;
    // Rows of the forward rotation are columns of its inverse. The last
    // column of the rigid inverse is -Rᵀt. All translations are in metres.
    const m = 16 * i;
    inverseBind.set([
      1-s*(y*y+z*z), s*(x*y-z*w), s*(x*z+y*w), 0,
      s*(x*y+z*w), 1-s*(x*x+z*z), s*(y*z-x*w), 0,
      s*(x*z-y*w), s*(y*z+x*w), 1-s*(x*x+y*y), 0,
      0, 0, 0, 1,
    ], m);
    for (let k = 0; k < 3; k++) {
      inverseBind[m+12+k] = -(inverseBind[m+k]*tx + inverseBind[m+4+k]*ty + inverseBind[m+8+k]*tz);
    }
  }

  const positions = new Float32Array(model.positions.length);
  const normals = new Float32Array(model.normals.length);
  const jointIndices = new Uint16Array(sourceIndex.length);
  for (let i = 0; i < sourceIndex.length; i++) {
    const joint = jointForVertex[sourceIndex[i]];
    assert.ok(Number.isInteger(joint) && joint >= 0 && joint < bones.length, 'Missing replay joint');
    jointIndices[i] = joint;
    const p = i * 3;
    for (let k = 0; k < 3; k++) {
      const row = joint * 16 + k * 4;
      const a = inverseBind[row], b = inverseBind[row+1], c = inverseBind[row+2];
      positions[p+k] = a*model.positions[p] + b*model.positions[p+1] + c*model.positions[p+2] + bones[joint].translations[k];
      normals[p+k] = a*model.normals[p] + b*model.normals[p+1] + c*model.normals[p+2];
    }
  }
  return { positions, normals, jointIndices, inverseBind };
}
