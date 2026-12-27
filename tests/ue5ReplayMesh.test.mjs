import test from 'node:test'
import assert from 'node:assert/strict'
import { introKit } from '../src/street/motion/introTrack.ts'
import { initialLook, switchModel } from '../src/street/motion/settings.ts'
import { replayGeometry } from '../scripts/ue5/replayMesh.mjs'

function normalAt(points, stride, a, b, c) {
  const d = (i, k) => points[i * stride + k] - points[a * stride + k]
  const cross = (j, k) => d(b, j) * d(c, k) - d(b, k) * d(c, j)
  return [cross(1, 2), cross(2, 0), cross(0, 1)]
}

for (const model of [0, 1]) {
  test('Replay ' + model + ' retains the moving mesh, local joint offsets and outward hoops', () => {
    const look = switchModel(initialLook, model)
    const { vertices, indices } = introKit(look, false, undefined, true, true)
    const { sourceVertices, sourceIndex, positions, normals, colors, uv, groups } = replayGeometry(look)
    assert.deepEqual(sourceVertices, vertices)
    assert.ok(sourceIndex instanceof Uint16Array && sourceIndex.length < 65536)
    for (const channel of [positions, normals, colors, uv]) {
      assert.ok(channel instanceof Float32Array && channel.every(Number.isFinite))
      assert.equal(channel.length, sourceIndex.length * (channel === uv ? 2 : 3))
    }
    assert.ok(colors.every(x => x >= 0 && x <= 1))
    sourceIndex.forEach((src, i) => {
      const tag = vertices[src * 10 + 9]
      assert.ok(tag >= 14 && tag < 27)
      for (let k = 0; k < 3; k++) assert.equal(positions[3*i + k], Math.fround(.005 * vertices[10*src + k]))
      assert.ok(Math.abs(Math.hypot(...normals.subarray(3*i, 3*i + 3)) - 1) < 1e-6)
    })
    // Each non-degenerate source triangle must survive the material split.
    const key = (a, b, c) => a + '/' + Math.min(b, c) + '/' + Math.max(b, c)
    const kept = new Set()
    for (const g of groups) {
      assert.ok(g.indices instanceof Uint16Array && g.indices.length % 3 === 0)
      for (let i = 0; i < g.indices.length; i += 3) {
        const [a, b, c] = g.indices.subarray(i, i + 3)
        kept.add(key(sourceIndex[a], sourceIndex[b], sourceIndex[c]))
        const n = normalAt(positions, 3, a, b, c)
        assert.ok(n.some(x => x !== 0))
        if (g.name === 'Metal') assert.ok(n.reduce((sum, x, k) => sum + x * normals[3*a + k], 0) > 0)
      }
    }
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.subarray(i, i + 3)
      if (normalAt(vertices, 10, a, b, c).some(x => x !== 0)) assert.ok(kept.delete(key(a, b, c)))
    }
    assert.equal(kept.size, 0)
    assert.equal(groups.some(g => g.name === 'Metal'), model === 1)
  })
}

test('Replay atlas keeps the chest print split at the spine and the uncovered face centred', () => {
  const { groups, uv, colors, sourceIndex, sourceVertices } = replayGeometry({ ...initialLook, accessory: 1 })
  assert.deepEqual(groups.filter(g => g.textured).map(g => g.name).sort(), ['Chest', 'Face'])
  assert.ok(groups.every(g => g.name !== 'Visor'))
  for (const g of groups.filter(g => g.textured)) {
    const left = g.name === 'Chest' ? .5 : 0
    let front = false
    const rear = new Map()
    for (const i of g.indices) {
      const p = sourceIndex[i] * 10, u = uv[2*i], v = uv[2*i + 1]
      assert.ok(u > left && u < left + .5 && v > 0 && v < .5)
      assert.ok(colors.subarray(3*i, 3*i + 3).every(x => x === 1))
      if (sourceVertices[p] > 15 && sourceVertices[p + 2] === 0) {
        assert.equal(u, left + .25)
        front = true
      }
      if (sourceVertices[p] < 0 && Math.abs(sourceVertices[p + 2]) < 1e-5) {
        if (!rear.has(p)) rear.set(p, new Set())
        rear.get(p).add(u)
      }
    }
    assert.ok(front && rear.size > 0)
    for (const edges of rear.values()) assert.deepEqual([...edges].sort(), [left + .002, left + .498].map(Math.fround))
    if (g.name === 'Chest') for (let i = 0; i < g.indices.length; i += 3) {
      const us = Array.from(g.indices.subarray(i, i + 3), j => uv[2*j])
      assert.ok(Math.max(...us) - Math.min(...us) < .07)
    }
  }
})

test('Mirror glass stays blue or pink independently of lime trim, Pulse Shades keep the chosen accent', () => {
  function lens(look) {
    const { groups, colors } = replayGeometry(look)
    const i = groups.find(g => g.name === 'Visor').indices[0] * 3
    return colors.slice(i, i + 3)
  }
  const [r, g, b] = lens(initialLook)
  assert.ok(b > g && g > r)
  const pink = lens(switchModel(initialLook, 1))
  assert.ok(pink[0] > pink[2] && pink[2] > pink[1])
  const shades = lens({ ...initialLook, accessory: 5 })
  assert.ok(shades[1] > shades[0] && shades[0] > shades[2])
  assert.throws(() => replayGeometry({ ...initialLook, skin: -1 }), RangeError)
})

test('the ribbed lower edge stays on the hem of both replay hoodies',()=>{
  for(const model of [0,1]){
    const {groups,uv,sourceIndex,sourceVertices:v}=replayGeometry({...switchModel(initialLook,model),top:3})
    const chest=groups.find(g=>g.name==='Chest')
    const bottom=model===1?52:12
    let hits=0
    for(const i of chest.indices){
      const y=v[10*sourceIndex[i]+1]
      assert.ok(y>=bottom&&y<=113)
      if(y===bottom){
        assert.ok(Math.abs(uv[2*i+1]-.498)<1e-6)
        hits++
      }
    }
    assert.ok(hits>0)
  }
})
