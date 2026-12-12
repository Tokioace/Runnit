import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const target = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173')
assert.equal(target.protocol, 'http:')
assert.equal(target.hostname, '127.0.0.1')
assert.equal(target.href, target.origin + '/')

const playwright = await import(process.env.STREET_QA_PLAYWRIGHT ?? 'playwright')
const engine = process.env.STREET_QA_ENGINE ?? 'chromium'
assert.ok(['chromium', 'webkit'].includes(engine))
const output = process.env.STREET_QA_OUTPUT ?? await mkdtemp(join(tmpdir(), 'street-qa-browser-'))
await mkdir(output, { recursive: true })
const browser = await playwright[engine].launch({ executablePath: process.env.STREET_QA_BROWSER })
const ports = [[320, 568], [375, 667], [375, 812], [390, 844], [393, 852],
  [402, 874], [414, 896], [430, 932], [440, 956]]
const requiredPaths = ['/', '/races', '/routes', '/rivals', '/runner', '/intro',
  '/coach', '/leaderboard', '/stats', '/profile', '/map', '/ghost-run']
const errors = []
const external = new Set()

async function context(width, height) {
  const instance = await browser.newContext({
    baseURL: target.origin,
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  await instance.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === target.origin || ['data:', 'blob:'].includes(url.protocol)) return route.continue()
    external.add(url.origin)
    return route.abort('blockedbyclient')
  })
  instance.on('page', page => {
    page.on('pageerror', error => errors.push(page.url() + ': ' + error.message))
  })
  return instance
}

async function register(page, name) {
  const response = await page.goto('/login?register=1')
  assert.equal(response.status(), 200)
  const form = page.locator('form').first()
  await form.locator('input:not([type=password]):visible').first().fill(name)
  await form.locator('input[type=password]:visible').fill('Synthetic-Test-Only')
  const complete = page.waitForResponse(response => response.url().endsWith('/api/street') &&
    response.request().postDataJSON()?.action === 'register')
  await form.locator('button[type=submit]').click()
  const registered = await complete
  assert.equal(registered.status(), 200, await registered.text())
  const identity = await registered.json()
  assert.equal(identity.name, name)
  assert.ok(identity.id)
  return identity
}

async function inspect(page, path, width, height) {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' })
  assert.equal(response.status(), 200)
  await page.locator('main, [role=main], dialog[open]').first().waitFor({ state: 'visible' })
  await page.evaluate(() => document.fonts.ready)
  const metrics = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    title: document.querySelector('h1, dialog[open] h2')?.textContent?.trim() || null,
    userText: document.body.innerText.trim().length,
  }))
  assert.ok(metrics.userText > 0, 'Blank route ' + path)
  assert.equal(metrics.width, width, 'Viewport width for ' + path)
  if (width === 320 || width === 440) {
    await page.screenshot({
      path: join(output, (path.replaceAll('/', '_') || '_') + '-' + width + '.png'),
      timeout: 10000,
    })
  }
  console.log(JSON.stringify({ kind: 'viewport', path, width, height, ...metrics }))
  return metrics.scroll <= width + 1
}

try {
  const alpha = await context(375, 667)
  const bravo = await context(440, 956)
  const first = await alpha.newPage()
  const second = await bravo.newPage()
  const suffix = Date.now().toString(36)
  const runnerA = await register(first, 'QA Alpha ' + suffix)
  const runnerB = await register(second, 'QA Bravo ' + suffix)
  assert.notEqual(runnerA.id, runnerB.id)
  assert.ok((await alpha.cookies()).some(cookie => cookie.name === 'street' && cookie.httpOnly))
  assert.ok((await bravo.cookies()).some(cookie => cookie.name === 'street' && cookie.httpOnly))
  console.log(JSON.stringify({ kind: 'registered', accounts: 2 }))
  const cases = requiredPaths.concat('/community-profile/' + runnerB.id)
  const failures = []
  for (const [width, height] of ports) {
    await second.setViewportSize({ width, height })
    for (const path of cases) {
      try {
        if (!await inspect(second, path, width, height)) failures.push(`${path} ${width}×${height}: horizontal overflow`)
      } catch (error) {
        failures.push(`${path} ${width}×${height}: ${error.message}`)
      }
    }
  }
  console.log(JSON.stringify({ kind: 'external-blocked', origins: [...external].sort() }))
  console.log(JSON.stringify({ kind: 'screenshots', directory: output }))
  assert.deepEqual([...new Set([...failures, ...errors])], [])
} finally {
  await browser.close()
}
