// Use the shipped Studio patterns. Node's TypeScript loader needs the extension
// on the one relative import which the app normally resolves through Vite.
import { registerHooks } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { endianness } from 'node:os'

if (Number(process.versions.node.split('.')[0]) < 24 || endianness() !== 'LE') {
  throw new Error('Run with Node 24 or later on a little-endian machine')
}
const url = file => pathToFileURL(resolve('src/street/motion', file)).href
const { coachLooks } = await import(url('settings.ts'))
const mesh = url('studio/mesh.ts')
const hooks = registerHooks({
  resolve(id, context, next) {
    return next(id === '../settings' && context.parentURL === mesh ? '../settings.ts' : id, context)
  }
})
const { tailor, palette, stride } = await import(mesh).finally(() => hooks.deregister())
const look = [coachLooks.Zak, coachLooks.Zoe][Number(process.argv[2])]
// The native CC0 skin is built in Python. Get the fitted accessories only.
const head = tailor(look, 'face', 'gallery')
const shoes = tailor(look, 'shoes')
if (stride !== 12) throw new Error('Unexpected Studio mesh layout')

// One local pipe per athlete. Array lengths are element counts, not bytes.
const arrays = [head.vertices, head.indices, palette(look), shoes.vertices, shoes.indices]
const header = Uint32Array.of(...arrays.map(a => a.length))
process.stdout.write(Buffer.concat([header, ...arrays].map(a =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength))))
