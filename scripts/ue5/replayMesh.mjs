import { introKit, replayPrintLength } from '../../src/street/motion/introTrack.ts'
import { choices } from '../../src/street/motion/settings.ts'

// The moving runner uses the film mesh. Each vertex is local to its own
// joint, Y up, X along the lane. The rig applies the bind pose afterwards.
const stride = 10
const metres = value => Math.fround(value * .005)
const linear = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4
const inset = x => Math.max(.004, Math.min(.996, x))
const rgb = hex => [1, 3, 5].map(i => Math.fround(parseInt(hex.slice(i, i + 2), 16) / 255))

// Material response is approximate. Keep the original tint in COLOR_0
// except where a Creator tile already supplies the complete base colour.
const finishes = {
  Kit: { roughness: .58 },
  Chest: { roughness: .56, textured: true },
  Face: { roughness: .62, textured: true },
  Hair: { roughness: .42 },
  Visor: { roughness: .12, metallic: .48 },
  Metal: { roughness: .23, metallic: .88 },
}

export function replayGeometry(look) {
  for (const [field, options] of Object.entries(choices)) {
    const n = look?.[field]
    if (!Number.isInteger(n) || n < 0 || n >= options.length) throw new RangeError('Invalid Creator option ' + field)
  }
  const { vertices: v, indices } = introKit(look, false, undefined, true, true)
  const lengthOfPrint = replayPrintLength(look)
  const hair = rgb(choices.tint[look.tint]), gold = rgb('#ffbd30')
  const lens = rgb(look.accent === 3 ? '#fb1bcd' : '#126df7')
  const matches = (p, dye) => dye.every((value, k) => v[p + 6 + k] === value)
  function material(p) {
    const tag = v[p + 9]
    if (tag < 14 || tag >= 27) throw new RangeError('Expected centre runner')
    if (tag === 14.875) return 'Chest'
    if (tag === 15.5 || tag === 15.625) return 'Visor'
    if (tag === 15.0625) return 'Face'
    if (tag === 15 && matches(p, gold)) return 'Metal'
    if (tag % 1 === .25 || ((tag === 15 || tag === 16) && matches(p, hair))) return 'Hair'
    return 'Kit'
  }

  const positions = [], normals = [], colors = [], uv = [], sourceIndex = []
  const triangles = new Map()
  const remap = new Map()
  function vertex(p, name, right) {
    const x = v[p], y = v[p + 1], z = v[p + 2]
    // Rings have a shared vertex on the spine. Duplicate just this column
    // so the left half of a print cannot interpolate across the whole tile.
    // The chin closes in front of the neck. Follow the two lowest rings
    // forward to avoid folding the portrait under the jaw.
    const forward = name === 'Face' ? x - Math.min(13, Math.max(0, 12 - 1.25 * y)) : x
    const seam = finishes[name].textured && forward < 0 && Math.abs(z) < 1e-5
    const source = p / stride
    const key = seam && right ? source + v.length / stride : source
    if (remap.has(key)) return remap.get(key)
    const dest = sourceIndex.length
    remap.set(key, dest)
    sourceIndex.push(source)
    positions.push(metres(x), metres(y), metres(z))
    const length = Math.hypot(v[p + 3], v[p + 4], v[p + 5])
    if (!length) throw new Error('Missing replay normal')
    normals.push(v[p + 3] / length, v[p + 4] / length, v[p + 5] / length)
    if (finishes[name].textured) {
      const chest = name === 'Chest'
      // The replay projects its jersey by angle in the fragment shader.
      // Approximate that projection at the vertices. Reuse the doubled
      // density of the portrait tile around the eyes (y=25) and lips (y=9.5).
      const turn = Math.atan2(-z * (chest ? .68 : 1), forward) / (2 * Math.PI)
      const dist = Math.abs(turn)
      const portrait = .5 + Math.sign(turn) * (dist <= .1875 ? 2 * dist : .375 + (dist - .1875) * .4)
      const u = seam ? Number(right) : chest ? .5 + turn : portrait
      const t = chest ? (113 - y) / lengthOfPrint : (54.5 - y) / 60
      uv.push((chest ? .5 : 0) + .5 * inset(u), .5 * inset(t))
      colors.push(1, 1, 1)
    } else {
      uv.push(0, 0)
      for (let k = 0; k < 3; k++) {
        let dye = v[p + 6 + k]
        if (name === 'Visor') {
          // The mirror uses Creator glass. Pulse Shades keep the selected
          // trim. The live skyline and eye-dependent flare stay in GLSL.
          if (v[p + 9] === 15.5) dye = lens[k]
          const frame = x <= 10 || y < 20 || y > 34
          const glint = Math.max(0, 1 - Math.abs(y - 26.4 - 1.6 * Math.sin(.14 * z)) / 5)
          dye = frame ? .06 + .14 * dye : Math.min(1, .06 + .76 * dye + .35 * glint)
        }
        colors.push(linear(dye))
      }
    }
    return dest
  }

  const delta = (p, q, k) => metres(v[p + k]) - metres(v[q + k])
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * stride, b = indices[i + 1] * stride, c = indices[i + 2] * stride
    const x = delta(b, a, 0), y = delta(b, a, 1), z = delta(b, a, 2)
    const u = delta(c, a, 0), w = delta(c, a, 1), d = delta(c, a, 2)
    // Rounded caps and pointed locks share positions at the last ring.
    const nx = y * d - z * w, ny = z * u - x * d, nz = x * w - y * u
    if (nx === 0 && ny === 0 && nz === 0) continue
    const name = material(a)
    if (!triangles.has(name)) triangles.set(name, [])
    const right = v[a + 2] + v[b + 2] + v[c + 2] < 0
    // The two hoops share indices in WebGL. In glTF the mirrored side
    // would shade inside out when the back-face normal gets flipped.
    const flip = name === 'Metal' && nx * v[a + 3] + ny * v[a + 4] + nz * v[a + 5] < 0
    triangles.get(name).push(vertex(a, name, right), vertex(flip ? c : b, name, right), vertex(flip ? b : c, name, right))
  }
  if (sourceIndex.length > 65535) throw new RangeError('Replay vertex budget')
  const groups = Array.from(triangles, ([name, list]) => ({
    name, indices: new Uint16Array(list), metallic: 0, textured: false, ...finishes[name],
  }))
  return {
    positions: new Float32Array(positions), normals: new Float32Array(normals),
    colors: new Float32Array(colors), uv: new Float32Array(uv), groups,
    sourceVertices: v, sourceIndex: new Uint16Array(sourceIndex),
  }
}
