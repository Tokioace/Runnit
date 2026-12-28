import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { decodeStreetAudio } from '../src/street/motion/bundledAudio.ts'

// Vite also resolves the extensionless imports in these two controllers.
const hooks = registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.includes('/street/motion/') &&
      ['../../lib/arcadeRaceAudio', './settings'].includes(id)) return next(id + '.ts', context)
    return next(id, context)
  },
})
const [opening, voice] = await Promise.all([
  import('../src/street/motion/openingAudio.ts'), import('../src/street/motion/announcer.ts'),
]).finally(() => hooks.deregister())

const settle = () => new Promise(resolve => setImmediate(resolve))
const ios = 'capacitor://localhost'
function install(t, values) {
  for (const [key, value] of Object.entries(values)) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => saved ? Object.defineProperty(globalThis, key, saved) : delete globalThis[key])
  }
}

test('bundled intro, start crowd and announcer use complete byte ranges and the original GO clock', async t => {
  const calls = [], starts = []
  const ctx = Object.assign(new EventTarget(), {
    state: 'running', currentTime: 10, destination: {},
    async decodeAudioData(bytes) { return { id: new Uint8Array(bytes)[0], duration: 16 } },
    createGain() {
      return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, disconnect() {} }
    },
    createBufferSource() {
      return {
        context: ctx, connect(node) { return node }, disconnect() {}, stop() {},
        start(at, offset) { starts.push([this.buffer.id, at, offset]) },
      }
    },
  })
  t.after(() => { ctx.state = 'closed' })
  install(t, {
    location: new URL(ios + '/intro'), document: new EventTarget(),
    window: Object.assign(new EventTarget(), { AudioContext: class { constructor() { return ctx } } }),
    fetch: async (path, options) => {
      calls.push([path, options.headers?.Range])
      return new Response(Uint8Array.of(calls.length), { status: 206, headers: { 'Content-Range': 'bytes 0-0/1' } })
    },
  })
  const track = opening.openingTrack()
  track.sync(ctx, performance.now(), .21)
  opening.prepareFans()
  voice.warmAnnouncer()
  await settle()
  assert.equal(starts[0][0], 1)
  track.stop()
  const stop = opening.entrance()
  await settle()
  assert.equal(starts[1][0], 2)
  stop()
  const logo = voice.announce(ctx, 'logo')
  await settle()
  logo()
  voice.letsRace({})
  await settle()
  voice.leaveRaceMenu()
  const cancel = voice.startCall(ctx, 14)
  await settle()
  cancel()
  assert.deepEqual(calls, ['slipstream', 'terraces', 'voice/arcade-en'].map(name => ['/street/' + name + '.mp3', 'bytes=0-']))
  assert.deepEqual(starts.slice(2), [
    [3, 10, .04], [3, 10, 1.4432], [3, 12, 2.6426], [3, 13, 3.4322], [3, 14, 4.1135],
  ])
})

test('only a readable statusless response for the exact bundled MP3 can reach the decoder', async t => {
  const location = new URL(ios + '/intro')
  const url = ios + '/street/slipstream.mp3'
  const response = { status: 0, ok: false, type: 'basic', url, arrayBuffer: async () => new ArrayBuffer(8) }
  const ctx = { decodeAudioData: bytes => bytes.byteLength }
  let result = response
  install(t, { location, fetch: async () => result })
  assert.equal(await decodeStreetAudio(ctx, 'slipstream'), 8)
  for (const change of [{ type: 'opaque' }, { type: 'error' }, { url: url + '.html' }, { redirected: true }, { status: 404 }]) {
    result = { ...response, ...change }
    await assert.rejects(decodeStreetAudio(ctx, 'slipstream'), /unavailable/)
  }
  result = response
  for (const href of ['https://localhost/intro', 'capacitor://localhost.example/intro',
    'capacitor://localhost:9000/', 'capacitor://localhost@other/']) {
    location.href = href
    await assert.rejects(decodeStreetAudio(ctx, 'slipstream'), /unavailable/)
  }
})

test('web requests keep their abort signal and skip the range header, partial and empty files fail closed', async t => {
  const request = new AbortController()
  const calls = []
  let response = new Response(Uint8Array.of(1, 2))
  install(t, {
    location: new URL('https://localhost/intro'),
    fetch: async (path, options) => { calls.push(options); return response },
  })
  const ctx = { decodeAudioData: bytes => bytes.byteLength }
  const load = () => decodeStreetAudio(ctx, 'voice/Zoe-route', request.signal)
  assert.equal(await load(), 2)
  assert.deepEqual(calls, [{ signal: request.signal }])
  for (const range of ['bytes 0-1/4', 'bytes 2-3/4', 'bytes 0-3/4']) {
    response = new Response(Uint8Array.of(1, 2), { status: 206, headers: { 'Content-Range': range } })
    await assert.rejects(load(), /Incomplete/)
  }
  response = new Response()
  await assert.rejects(load(), /Incomplete/)
  response = new Response(Uint8Array.of(1))
  request.abort()
  await assert.rejects(load(), { name: 'AbortError' })
})
