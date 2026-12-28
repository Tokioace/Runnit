import { isBundledIosLocation } from '../../lib/authRedirect.ts'

// Capacitor iOS serves bare media requests as URLResponse (no HTTP status).
// Its byte-range path returns an HTTP 206 with a Content-Range instead.
// Web Audio needs the entire file, even for a short clip from a voice reel.
export async function decodeStreetAudio(ctx: AudioContext, name: string, signal?: AbortSignal) {
  const path = '/street/' + name + '.mp3'
  const ios = isBundledIosLocation(globalThis.location?.href ?? '')
  const response = await fetch(path, ios
    ? { signal, headers: { Range: 'bytes=0-' }, redirect: 'error' }
    : { signal })
  // Some WebKit versions strip Range. Only accept a statusless response
  // for the exact local file, never an opaque response or a remote error.
  const localFile = ios && response.status === 0 && response.type === 'basic' &&
    response.url === 'capacitor://localhost' + path
  if ((!response.ok && !localFile) || response.redirected) throw Error('Street audio unavailable')
  const bytes = await response.arrayBuffer()
  signal?.throwIfAborted()
  if (!bytes.byteLength || (response.status === 206 &&
    response.headers.get('Content-Range') !== `bytes 0-${bytes.byteLength - 1}/${bytes.byteLength}`))
    throw Error('Incomplete Street audio')
  return ctx.decodeAudioData(bytes)
}
