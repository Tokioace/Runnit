// Local mobile Chromium with an explicitly suspended Web Audio clock.
// This checks the gesture path, not physical Safari output or the mute switch.
import assert from 'node:assert/strict'
const target = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(target.hostname, '127.0.0.1')
assert.equal(target.protocol, 'http:')
const { chromium } = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.STREET_QA_BROWSER })
const errors = []
async function intro(enabled, volume) {
  const page = await browser.newPage({
    baseURL: target.origin, viewport: { width:390, height:844 },
    isMobile:true, hasTouch:true, serviceWorkers:'block', reducedMotion:'no-preference'
  })
  page.setDefaultTimeout(6000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === target.origin ? route.continue() : route.abort())
  await page.addInitScript(({enabled,volume}) => {
    localStorage.setItem('runnit:music-enabled', enabled ? '1' : '0')
    localStorage.setItem('runnit:music-volume-v2', String(volume))
    localStorage.setItem('runnit:sfx-volume', '0')
    window.audioLog = { contexts:0, resumes:0, songs:0, effects:0 }
    const log = window.audioLog
    window.AudioContext = class extends window.AudioContext {
      constructor(...args) {
        super(...args)
        log.contexts++
        window.ctx = this
      }
      resume() {
        log.resumes++
        return super.resume()
      }
    }
    const oscillator = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function(...args) {
      log.effects++
      return oscillator.apply(this,args)
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(...args) {
      if (Math.round(this.buffer.duration * 1000) === 16000) log.songs++
      else log.effects++
      return start.apply(this,args)
    }
  }, {enabled,volume})
  const files = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.endsWith('.mp3')) files.push(path)
  })
  await page.goto('/intro')
  await page.locator('.run-frame').waitFor()
  return {page,files}
}
try {
  const {page:music,files} = await intro(true, .2)
  await music.waitForFunction(() => window.ctx)
  await music.evaluate(() => window.ctx.suspend())
  const listen = music.getByRole('button', { name:'Ton aktivieren' })
  await listen.waitFor()
  const before = await music.evaluate(() => ({...window.audioLog}))
  await listen.tap()
  await music.waitForFunction(n => window.ctx.state === 'running' && window.audioLog.songs > n, before.songs)
  await listen.waitFor({state:'hidden'})
  await music.touchscreen.tap(155,350)
  await music.waitForTimeout(300)
  const after = await music.evaluate(() => window.audioLog)
  assert.equal(after.contexts, 1)
  assert.equal(after.effects, 0)
  assert.equal(after.songs, before.songs + 1)
  assert.equal(after.resumes, before.resumes + 1)
  const toggle = music.getByRole('button', {name:'Hintergrundmusik'})
  await toggle.tap()
  await music.evaluate(() => window.ctx.suspend())
  await toggle.tap()
  await music.waitForFunction(n => window.ctx.state === 'running' && window.audioLog.songs === n + 1, after.songs)
  assert.deepEqual(files, ['/street/slipstream.mp3'])
  await music.close()

  for (const [enabled,volume] of [[true,0],[false,.2]]) {
    const {page:silent,files} = await intro(enabled,volume)
    await silent.touchscreen.tap(155,350)
    await silent.emulateMedia({reducedMotion:'reduce'})
    await silent.locator('.run-start').tap()
    await silent.locator('.sr-home').waitFor()
    assert.equal(await silent.evaluate(() => window.audioLog.contexts), 0)
    assert.deepEqual(files, [])
    await silent.close()
  }
  assert.deepEqual(errors, [])
  console.log('PASS music-only gesture unlock, no duplicate score, silent intro and CTA allocate no audio')
} finally { await browser.close() }
