import { registerHooks } from 'node:module';
import { choices } from '../../src/street/motion/settings.ts';

// Resolve the Studio mesh's one extensionless Vite import only while loading it.
const mesh = new URL('../../src/street/motion/studio/mesh.ts', import.meta.url);
const hooks = registerHooks({
  resolve(id, context, next) {
    return next(context.parentURL === mesh.href && id === '../settings' ? '../settings.ts' : id, context);
  },
});
const { braidDye, palette, stride, tailor } = await import(mesh.href).finally(() => hooks.deregister());

// Indexed by the low four bits of the Studio material tag. Roughness and
// metallic factors approximate its procedural highlights in static glTF.
// The atlas origin is top left in both the Creator canvas and glTF.
const finishes = [
  { name: 'Trim', metallic: 0, roughness: .57 },
  { name: 'Face', metallic: 0, roughness: .62, rect: [0, 0, .5, .5] },
  { name: 'Chest', metallic: 0, roughness: .56, rect: [.5, 0, .5, .5] },
  { name: 'Sleeves', metallic: 0, roughness: .56, rect: [0, .5, .5, .5] },
  { name: 'Trousers', metallic: 0, roughness: .64, rect: [.5, .5, .5, .375] },
  { name: 'Visor', metallic: .48, roughness: .12 },
  { name: 'Metal', metallic: .88, roughness: .23 },
  { name: 'Hair', metallic: 0, roughness: .42 },
  { name: 'Skin', metallic: 0, roughness: .62 },
  null, // Studio contact shadow
  { name: 'Shoes', metallic: 0, roughness: .5, rect: [.5, .875, .5, .125] },
  { name: 'Stubble', metallic: 0, roughness: .76 },
  null, // The standalone study's fixed suit never appears on editable runners.
  { name: 'Face', metallic: 0, roughness: .62, rect: [0, 0, .5, .5] },
];

const clamp = (x, inset = 0) => Math.min(1 - inset, Math.max(inset, x));
const linear = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// The live glass reflects the room. Its palette slot is a selector, not
// literal frame paint (the lime Track outfit still has a blue mirror).
const blueLens = [[18,109,247], [57,215,255], [6,34,142], [24,119,255]];
const pinkLens = [[251,27,205], [255,137,231], [129,13,121], [251,44,170]];
function visorColor(pink, t, channel) {
  const tones=pink?pinkLens:blueLens;
  const band=t<=.375?0:t<=.5?1:2;
  const f=band===0?t/.375:band===1?(t-.375)*8:(t-.5)*2;
  return (tones[band][channel]*(1-f)+tones[band+1][channel]*f)/255;
}

export function creatorGeometry(look,stance='idle',head) {
  if(stance!=='idle' && (stance!=='welcome'||look?.top!==3))throw new RangeError('Invalid Creator stance');
  for (const [field, values] of Object.entries(choices)) {
    const value = look?.[field];
    if (!Number.isInteger(value) || value < 0 || value >= values.length) {
      throw new RangeError('Invalid Creator option ' + field);
    }
  }
  const { vertices: v, indices } = tailor(look,undefined,stance,head);
  const dyes = palette(look);
  const count = v.length / stride;
  const remap = new Int32Array(head ? 2 * count : count).fill(-1);
  const triangles = finishes.map(() => []);
  // The Creator already uses right-handed Y-up, +Z forward. Quantise to
  // glTF metres before checking area, so collapsed tips cannot survive.
  for (let i = 0; i < v.length; i += stride) {
    v[i] /= 100;
    v[i + 1] /= 100;
    v[i + 2] /= 100;
  }
  let used = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * stride, b = indices[i + 1] * stride, c = indices[i + 2] * stride;
    const finish = v[a + 11] % 16;
    if (finish === 9) continue;
    const x = v[b] - v[a], y = v[b + 1] - v[a + 1], z = v[b + 2] - v[a + 2];
    const u = v[c] - v[a], w = v[c + 1] - v[a + 1], d = v[c + 2] - v[a + 2];
    const nx = y * d - z * w, ny = z * u - x * d, nz = x * w - y * u;
    if (nx === 0 && ny === 0 && nz === 0) continue;
    // A rear surface can share the face's projected coordinates. Split
    // only the boundary vertices and map the rear into the plain margin.
    const bare = finish === 13 && !(v[a + 7] || v[b + 7] || v[c + 7]);
    for (let j = i; j < i + 3; j++) {
      const source = indices[j] + (bare ? count : 0), p = indices[j] * stride;
      if (remap[source] === -1) {
        remap[source] = used++;
        // A tapered strand can end in several coincident vertices with
        // no tangent. Use its first adjacent non-degenerate face normal.
        if (v[p + 3] === 0 && v[p + 4] === 0 && v[p + 5] === 0) {
          v[p + 3] = nx;
          v[p + 4] = ny;
          v[p + 5] = nz;
        }
      }
      triangles[finish].push(remap[source]);
    }
  }

  if (used > 65535) throw new RangeError('Creator vertex budget');
  const positions = new Float32Array(used * 3);
  const normals = new Float32Array(used * 3);
  const colors = new Float32Array(used * 3);
  const uv = new Float32Array(used * 2);
  for (let source = 0; source < remap.length; source++) {
    const dest = remap[source];
    if (dest < 0) continue;
    const p = (source % count) * stride, finish = v[p + 11] % 16;
    const { rect } = finishes[finish];
    const s = v[p + 9], t = v[p + 10], inset = finish === 10 ? .014 : .004;
    uv[dest * 2] = rect ? rect[0] + rect[2] * clamp(s, inset) : s;
    uv[dest * 2 + 1] = rect ? rect[1] + rect[3] * clamp(t, inset) : t;
    if (source >= count) uv[dest * 2 + 1] *= .25;
    const length = Math.hypot(v[p + 3], v[p + 4], v[p + 5]);
    const red = v[p + 6];
    // Reproduce the vertex shader's hair-to-skin blend in sRGB before
    // converting to linear COLOR_0. Atlas texels carry their own colour.
    const fade = finish === 11
      ? smoothstep(.62, 1, t) * (.32 + .36 * (1 - smoothstep(1.67, 1.74, v[p + 1]))) : 0;
    // Carry the same shading under the hood and along the gloves.
    // The direction-dependent window light remains a Studio effect.
    const contact = v[p + 11] === 56 || v[p + 11] === 24 ? 1 - v[p + 7] + v[p + 8] : 1;
    for (let k = 0; k < 3; k++) {
      positions[dest * 3 + k] = v[p + k];
      normals[dest * 3 + k] = v[p + 3 + k] / length;
      const dye = finish===5 ? visorColor(look.accent===3, t, k) : red < 0 ? dyes[(-red - 1) * 3 + k] : v[p + 6 + k];
      const diffuse = finish===7 && red===-4 ? braidDye(dye,v[p+7],k) : dye + fade * (dyes[6 + k] - dye);
      colors[dest * 3 + k] = rect ? 1 : linear(clamp(contact * diffuse));
    }
  }
  const groups = [];
  for (const [finish, list] of triangles.entries()) {
    if (!list.length) continue;
    const { name, rect, metallic, roughness } = finishes[finish];
    groups.push({ name, indices: new Uint16Array(list), textured: Boolean(rect), metallic, roughness });
  }
  return { positions, normals, uv, colors, groups };
}
