import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const origin = new URL(process.env.STREET_QA_ORIGIN ?? 'http://127.0.0.1:5173').origin
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'preview-'))
await mkdir(output,{recursive:true})
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({baseURL:origin,viewport:{width:375,height:524},isMobile:true,hasTouch:true})
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
page.on('console',e=>{if(e.type()==='error')errors.push([e.text(),e.location().url])})
page.setDefaultTimeout(10000)
await page.emulateMedia({reducedMotion:'reduce'})
try{
 await page.goto('/')
 const m=await (await page.request.get('/street/app.webmanifest')).json()
 for(const {src} of m.icons)assert.equal((await page.request.get(src)).status(),200)
 assert.equal(await page.locator('link[rel=apple-touch-icon]').getAttribute('href'),'/street/mark-180.png')
 const title=page.locator('.sr-home')
 await title.waitFor()
 await page.getByRole('combobox',{name:'Rennmodus'}).selectOption('ghost')
 await page.getByLabel('60 Meter').click()
 await page.getByRole('link',{name:/Zum Rennen/i}).click()
 await page.getByRole('button',{name:'1v1'}).click()
 await page.getByRole('button',{name:'50 m',exact:true}).click()
 await page.getByRole('link',{name:'Zur Startseite'}).click()
 assert.equal(await page.getByRole('combobox',{name:'Rennmodus'}).inputValue(),'live')
 assert.equal(await page.getByLabel('50 Meter').getAttribute('aria-pressed'),'true')
 await page.getByRole('link',{name:/Reaktionsstart/i}).click()
 await page.locator('.rx').waitFor()
 await page.locator('.rx-next').click()
 assert.equal(await page.getByRole('button',{name:'1v1'}).getAttribute('aria-pressed'),'true')
 assert.equal(await page.getByRole('button',{name:'50 m',exact:true}).getAttribute('aria-pressed'),'true')
 assert.deepEqual(errors,[])
 console.log('PASS manifest, icons, home → setup → home → start → setup keeps 50 m duel')
} finally {await browser.close()}
