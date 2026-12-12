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
    serviceWorkers: 'block',
    timezoneId: 'UTC',
  })
  instance.setDefaultTimeout(5000)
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
  await form.getByRole('button', { name: 'Konto erstellen' }).click()
  const registered = await complete
  assert.equal(registered.status(), 200, await registered.text())
  const identity = await registered.json()
  assert.equal(identity.name, name)
  assert.ok(identity.id)
  await page.getByRole('dialog', { name: 'Tutorial' }).waitFor()
  return identity
}

async function tutorial(page) {
  const dialog = page.getByRole('dialog', { name: 'Tutorial' })
  await dialog.getByRole('button', { name: 'Zak', exact: true }).click()
  assert.equal(await dialog.getByRole('button', { name: 'Zak', exact: true }).getAttribute('aria-pressed'), 'true')
  await dialog.getByRole('button', { name: 'Los geht’s' }).click()
  await dialog.getByRole('heading', { name: 'Sprint', exact: true }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/races')
  await dialog.getByRole('button', { name: 'Zurück', exact: true }).click()
  await dialog.getByRole('heading', { name: 'Willkommen', exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Tutorial überspringen' }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('.sr-home').waitFor()
  assert.equal(await dialog.count(), 0)
}

async function avatar(first, second) {
  await first.goto('/runner')
  await first.getByRole('button', { name: 'Singlet', exact: true }).click()
  await first.getByRole('button', { name: 'Look speichern' }).click()
  await first.getByText('Auf diesem Gerät gespeichert.', { exact: true }).waitFor()
  await first.reload()
  const selected = first.getByRole('button', { name: 'Singlet', exact: true })
  await selected.waitFor()
  assert.equal(await selected.getAttribute('aria-pressed'), 'true')
  await second.goto('/runner')
  const separate = second.getByRole('button', { name: 'Singlet', exact: true })
  await separate.waitFor()
  assert.equal(await separate.getAttribute('aria-pressed'), 'false')
}

async function intro(page) {
  await page.goto('/intro')
  await page.getByRole('button', { name: /Start your (run|game)/ }).click()
  await page.waitForURL(target.origin + '/')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  try {
    await page.goto('/intro')
    await page.getByRole('button', { name: 'Überspringen' }).click()
    await page.waitForURL(target.origin + '/')
  } finally {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
}

async function sprintEntries(page) {
  await page.goto('/races')
  const distancePicker = page.getByRole('group', { name: 'Sprintdistanz' })
  const modePicker = page.getByRole('group', { name: 'Rennmodus' })
  assert.deepEqual(await distancePicker.getByRole('button').allTextContents(), ['50 m', '60 m', '100 m'])
  for (const distance of [50, 60, 100]) {
    await distancePicker.getByRole('button', { name: distance + ' m', exact: true }).click()
    for (const [label, mode] of [['Solo', 'solo'], ['Ghost', 'ghost'], ['1v1', 'live']]) {
      await modePicker.getByRole('button', { name: label, exact: true }).click()
      const link = page.getByRole('link', { name: label + ' starten' })
      assert.equal(await link.getAttribute('href'), mode === 'live' ?
        '/map?distance=' + distance : '/ghost-run?mode=' + mode + '&distance=' + distance)
    }
  }
}

async function chat(first, second, recipient) {
  await first.goto('/rivals')
  await first.getByRole('button', { name: 'Runner', exact: true }).click()
  await first.getByRole('textbox', { name: 'Runner-Name' }).fill(recipient.name)
  await first.getByRole('button', { name: 'Suchen' }).click()
  await first.getByRole('button', { name: 'Chat anfragen oder öffnen' }).click()
  await first.getByText('Anfrage gesendet.', { exact: false }).waitFor()
  assert.equal(await first.getByRole('textbox', { name: 'Nachricht', exact: true }).count(), 0)
  await second.goto('/rivals')
  await second.getByRole('button', { name: 'Annehmen', exact: true }).click()
  await second.getByRole('textbox', { name: 'Nachricht', exact: true }).waitFor()
  const message = 'Synthetische Browser-Prüfung'
  await second.getByRole('textbox', { name: 'Nachricht', exact: true }).fill(message)
  await second.getByRole('button', { name: 'Senden', exact: true }).click()
  await first.getByRole('log').getByText(message, { exact: true }).waitFor({ timeout: 10000 })

  await first.getByRole('button', { name: 'Rennen planen' }).click()
  const time = new Date(Date.now() + 86400000).toISOString().slice(0, 16)
  await first.getByLabel('Startzeit 1').fill(time)
  await first.getByRole('button', { name: 'Anfrage senden' }).click()
  const plan = second.getByRole('article').filter({ hasText: '60 m · Sprint' })
  await plan.getByRole('button', { name: /· 0/ }).click({ timeout: 10000 })
  await first.getByText(recipient.name + ' · ', { exact: false }).first().waitFor()
  await first.getByRole('button', { name: 'Absagen', exact: true }).click()
  await plan.getByText('60 m · Sprint · Abgesagt').waitFor({ timeout: 10000 })

  await first.goto('/rivals')
  await first.getByRole('button', { name: 'Crew', exact: true }).click()
  await first.getByRole('textbox', { name: 'Crew-Name' }).fill('QA Crew')
  await first.getByRole('button', { name: 'Erstellen', exact: true }).click()
  await first.getByRole('button', { name: 'Freunde einladen' }).click()
  await first.getByRole('textbox', { name: 'Runner-Name' }).fill(recipient.name)
  await first.getByRole('button', { name: 'Suchen', exact: true }).click()
  await first.getByRole('button', { name: recipient.name + ' einladen' }).click()
  await first.getByText(recipient.name + ' · eingeladen', { exact: true }).waitFor()
  await second.goto('/rivals')
  await second.getByRole('button', { name: 'Annehmen', exact: true }).click()
  await second.getByRole('heading', { name: 'QA Crew', exact: true }).waitFor()
  const crewMessage = 'Synthetische Crew-Nachricht'
  await second.getByRole('textbox', { name: 'Nachricht', exact: true }).fill(crewMessage)
  await second.getByRole('button', { name: 'Senden', exact: true }).click()
  await first.getByRole('button', { name: 'Chat', exact: true }).click()
  await first.getByRole('log').getByText(crewMessage, { exact: true }).waitFor({ timeout: 10000 })
}

async function logout(page, name) {
  await page.goto('/profile')
  await page.getByRole('heading', { name, exact: true }).waitFor()
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click()
  await page.waitForURL(target.origin + '/')
  await page.goto('/profile')
  await page.getByRole('heading', { name: 'Gast', exact: true }).waitFor()
}

async function inspect(page, path, width, height) {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' })
  assert.equal(response.status(), 200)
  const root = path === '/map' ? '.runnit-map-arcade' : path === '/coach' ? 'dialog[open]' : 'main:not(.st-center)'
  await page.locator(root).first().waitFor({ state: 'visible' })
  if (path !== '/coach') assert.equal(new URL(page.url()).pathname, path)
  await page.evaluate(() => document.fonts.ready)
  const metrics = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    clientHeight: document.documentElement.clientHeight,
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
  const failures = []
  for (const [flow, run] of [
    ['tutorial', () => tutorial(first)],
    ['second-account-tutorial-skipped', () => second.getByRole('button', { name: 'Tutorial überspringen' }).click()],
    ['intro-and-reduced-motion', () => intro(first)],
    ['avatar', () => avatar(first, second)],
    ['sprint-entry-modes', () => sprintEntries(first)],
    ['chat-and-crew', () => chat(first, second, runnerB)],
  ]) {
    try {
      await run()
      console.log(JSON.stringify({ kind: 'flow', flow, passed: true }))
    } catch (error) {
      failures.push(flow + ': ' + error.message)
    }
  }
  const cases = requiredPaths.concat('/community-profile/' + runnerB.id)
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
  try {
    await logout(first, runnerA.name)
    await second.goto('/profile')
    await second.getByRole('heading', { name: runnerB.name, exact: true }).waitFor()
    console.log(JSON.stringify({ kind: 'flow', flow: 'isolated-logout', passed: true }))
  } catch (error) {
    failures.push('logout: ' + error.message)
  }
  console.log(JSON.stringify({ kind: 'external-blocked', origins: [...external].sort() }))
  console.log(JSON.stringify({ kind: 'screenshots', directory: output }))
  assert.deepEqual([...new Set([...failures, ...errors])], [])
} finally {
  await browser.close()
}
