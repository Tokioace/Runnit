// Internal input to support.py. Decode the checked-in RCB2 and evaluate the
// replay rig directly so the offline solve follows the app's bind weights.
import {readFileSync} from 'node:fs'
import {comicModel} from '../../src/street/motion/studio/comicModel.ts'
import {teamPaletteSize, teamStride, teamWeights} from '../../src/street/motion/studio/teamStride.ts'

const names = ['zak', 'zoe']
const id = names.indexOf(process.argv[2])
if (id < 0) throw Error('Expected zak or zoe')
const file = new URL('../../public/street/athletes/' + names[id] + '-comic.bin', import.meta.url)
const {vertices, indices} = comicModel(Uint8Array.from(readFileSync(file)).buffer, id)
const weights = teamWeights(vertices, id)
const palette = new Float32Array(teamPaletteSize)
const {center, grip} = teamStride(id, 0, 100, palette)
if (grip !== 0) throw Error('The support bake requires open fingers at set')

// Dual quaternion skinning from comic.vert, in metres above the track.
// The grip rotation is the identity throughout the set pose.
function project([x, y, z], i, j, t) {
  const dot = palette[i]*palette[j] + palette[i+1]*palette[j+1] +
    palette[i+2]*palette[j+2] + palette[i+3]*palette[j+3]
  const b = dot < 0 ? -t : t
  const q = n => palette[i+n]*(1-t) + palette[j+n]*b
  const a = q(0), d = q(1), c = q(2), w = q(3)
  const scale = 2/(a*a + d*d + c*c + w*w)
  const dx = (a*d-c*w)*y + (a*c+d*w)*z - (d*d+c*c)*x + w*q(4)-a*q(7)+d*q(6)-c*q(5)
  const dy = (a*d+c*w)*x - (a*a+c*c)*y + (d*c-a*w)*z + w*q(5)-d*q(7)+c*q(4)-a*q(6)
  const dz = (a*c-d*w)*x + (d*c+a*w)*y - (a*a+d*d)*z + w*q(6)-c*q(7)+a*q(5)-d*q(4)
  return [x + scale*dx, .89 - center + y + scale*dy, z + scale*dz]
}

const hands = [[], []]
const view = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength)
for (let offset = 0, k = 0; offset < vertices.length; offset += 14, k += 3) {
  const a = weights[k], b = weights[k+1], t = weights[k+2]/255
  const rest = [0, 2, 4].map(d => view.getInt16(offset+d, true)/14500)
  // Include the wrist transition and an unmoved forearm border.
  if (!(a === 7 || a >= 12 || ((b === 7 || b === 12) && rest[1] < .93))) continue
  const skin = p => project(p, 8*a, 8*b, t)
  const set = skin(rest)
  // Rows of the local-to-posed transform, sampled 1 mm along each axis.
  const basis = rest.flatMap((_, axis) => {
    const sample = skin(rest.map((x, j) => j === axis ? x + .001 : x))
    return sample.map((x, j) => (x-set[j])*1000)
  })
  hands[Number(rest[0] > 0)].push([offset/14, ...rest, ...set, ...basis, a, b, t])
}

// Only the Python caller writes files. Keep full precision in the hand rows.
process.stdout.write(JSON.stringify({
  vertices: Buffer.from(vertices).toString('base64'),
  indices: Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength).toString('base64'),
  hands,
}))
