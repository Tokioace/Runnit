import assert from 'node:assert/strict'
import test from 'node:test'
import { introKit } from '../src/street/motion/introTrack.ts'
import { coachLooks, initialLook, switchModel } from '../src/street/motion/settings.ts'
import { replayGeometry } from '../scripts/ue5/replayMesh.mjs'
import { buildRig } from '../scripts/ue5/replayRig.mjs'
import { bindReplay } from '../scripts/ue5/skin.mjs'
// Use the same Studio module resolution as the offline exporter.
import '../scripts/ue5/creator.mjs'
const { replayHead } = await import('../src/street/motion/studio/replayHead.ts')

const linear = x => Math.fround(x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
const coord = x => Math.fround(.5 * Math.max(.004, Math.min(.996, x)))
const material = new Map([[.1875,'Skin'], [.25,'Hair'], [.3125,'Metal'], [.5,'Visor'], [.625,'Visor']])

for (const look of [coachLooks.Zak, coachLooks.Zoe, { ...initialLook, accessory: 5, hair: 2 }]) {
  test('Studio replay preserves the portrait, accessories and weights for hair ' + look.hair, () => {
    const head = replayHead(look)
    const mesh = replayGeometry(look, head)
    const { sourceVertices: v, sourceIndex, groups, uv, colors } = mesh
    const rig = buildRig(v)
    const { jointIndices } = bindReplay(mesh, rig)
    const live = introKit(look, false, undefined, true, true, head)
    assert.deepEqual(v, live.vertices)
    assert.ok(live.indices.length > 65535 && sourceIndex.length < 65536)
    const seen = new Set()
    for (const { name, indices, textured, metallic } of groups) {
      assert.ok(indices.every(i => i < sourceIndex.length))
      for (const i of new Set(indices)) {
        const p = sourceIndex[i] * 10
        const tag = v[p + 9]
        if (tag !== 14.1875 && (tag < 15 || tag >= 17)) continue
        seen.add(tag)
        const joint = tag < 15 ? 'Torso' : tag < 16 ? 'Head' : 'Braids'
        assert.equal(rig.bones[jointIndices[i]].name, joint)
        if (tag === 15.0625) {
          assert.equal(name, 'Face')
          assert.ok(textured)
          assert.equal(uv[2*i], coord(v[p + 6]))
          assert.equal(uv[2*i + 1], coord(v[p + 7]))
          for (let k = 0; k < 3; k++) assert.equal(colors[3*i + k], 1)
        } else {
          assert.ok(!textured)
          assert.equal(name, material.get(tag % 1) ?? 'Kit')
          assert.equal(metallic > 0, name === 'Visor' || name === 'Metal')
          for (let k = 0; k < 3; k++) assert.equal(colors[3*i + k], linear(v[p + 6 + k]))
        }
      }
    }
    for (const tag of [14.1875, 15.0625, 15.1875, 15.25, 15.3125, look.accessory === 5 ? 15.625 : 15.5]) {
      assert.ok(seen.has(tag), 'Missing Studio material ' + tag)
    }
    assert.equal(seen.has(16.25), look.hair === 2 || look.hair === 5)
    assert.equal(seen.has(16.3125), look.hair === 5)
  })
}

test('Studio replay rejects invalid head data before index rebasing, leaving the compact export available', () => {
  const head = replayHead(initialLook)
  const broken = () => replayGeometry(initialLook, head)
  const first = head.indices[0]
  head.indices[0] = 65535
  assert.throws(broken, /triangle/)
  head.indices[0] = first
  head.vertices[first*10 + 6] = 1.25
  assert.throws(broken, /channel/)
  head.vertices[first*10 + 6] = NaN
  assert.throws(broken, /buffers/)
  assert.deepEqual(replayGeometry(initialLook).sourceVertices, introKit(initialLook, false, undefined, true, true).vertices)
})
