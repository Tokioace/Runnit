// Recovered 1v1 on the normal entry. Intercept all HTTP and WebSocket traffic.
// Use a synthetic PostgREST peer and server clock, not the Street preview API.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT || 'playwright')
const [dist, output] = process.argv.slice(2)
assert.ok(dist && output)
await mkdir(output,{recursive:true})
const root = resolve(dist)
const origin = 'http://127.0.0.1:4173'
const host = '10000000-0000-4000-8000-000000000001'
const peer = '10000000-0000-4000-8000-000000000002'
const browser = await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try {
  for (const distance of [75,50,60]) {
    const duel = {id:'20000000-0000-4000-8000-000000000001',host_user_id:host,challenger_user_id:peer,
      status:'matched',target_distance_m:distance,host_ready:false,challenger_ready:true,start_at:null}
    const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    const failures = [], mutations = []
    page.on('pageerror', e=>failures.push(e.message))
    await page.routeWebSocket('**/*', socket=>socket.close())
    await page.addInitScript(([id,denied])=>{
      localStorage.setItem('sb-runnit-preview-auth-token', JSON.stringify({
        access_token:'synthetic',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,
        user:{id,user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'},aud:'authenticated'}
      }))
      const fix = ()=>({timestamp:Date.now(),coords:{latitude:10,longitude:0,accuracy:3,altitude:null,altitudeAccuracy:null,heading:null,speed:null}})
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition(cb,fail){setTimeout(()=>denied?fail({code:1}):cb(fix()),0)},
        watchPosition(cb,fail){return setInterval(()=>denied?fail({code:1}):cb(fix()),500)},
        clearWatch(id){clearInterval(id)}
      }})
    },[host,distance===50])
    await page.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname
      if (url.origin===origin && !path.startsWith('/api/')) {
        const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
        if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(()=>route.abort())
      }
      if (url.origin==='https://runnit-preview.invalid' && req.headers().authorization==='Bearer synthetic') {
        if (req.method()==='GET') {
          if (path==='/rest/v1/duels') return route.fulfill({json:
            url.searchParams.get('id')==='eq.'+duel.id || (url.searchParams.get('status')==='eq.matched' && duel.status==='matched') ? [duel] : []})
          if (path==='/rest/v1/users') return route.fulfill({json:[{id:peer,username:'NeonRush'}]})
        }
        if (req.method()==='POST') {
          if (['/rest/v1/rpc/get_duels_nearby','/rest/v1/rpc/get_top_ghost_runs'].includes(path)) return route.fulfill({json:[]})
          if (path==='/rest/v1/rpc/duel_server_clock') return route.fulfill({json:Date.now()})
          mutations.push(path)
          if (req.postDataJSON().p_duel_id===duel.id) {
            if (path==='/rest/v1/rpc/ready_for_duel' && distance===60) {
              if (req.headers()['x-client-info']!=='runnit/sprint-60-v1') failures.push('Missing client capability')
              duel.host_ready=true
              duel.start_at=new Date(Date.now()+10000).toISOString()
              return route.fulfill({json:duel})
            }
            if (path==='/rest/v1/rpc/abort_duel') {
              duel.status='abandoned'
              return route.fulfill({json:duel})
            }
          }
        }
      }
      if (url.origin===origin || url.origin==='https://runnit-preview.invalid') failures.push(path)
      return route.abort()
    })
    page.setDefaultTimeout(9000)
    const capture = async name=>page.screenshot({path:resolve(output,distance+'-'+name+'.png'),animations:'disabled'})
    try {
      await page.goto(origin+'/map?distance=60',{waitUntil:'domcontentloaded'})
      await page.locator('.race-arcade-lobby').waitFor()
      if (distance!==75) await page.getByText('NeonRush').first().waitFor()
      if (distance===50) await page.locator('.race-arcade-primary').filter({hasText:/Standort gesperrt/i}).waitFor()
      await capture('lobby')
      if (distance===75) {
        assert.equal(await page.locator('.race-arcade-lobby .race-arcade-primary').count(),0)
        assert.doesNotMatch(await page.locator('.race-arcade-lobby').innerText(),/READY|75 M|GEGNER GEFUNDEN/i)
        assert.match(await page.locator('.race-arcade-lobby').innerText(),/Archiv/i)
        await page.locator('.race-arcade-lobby .race-arcade-danger-link').click()
      } else if (distance===50) {
        assert.ok(await page.locator('.race-arcade-lobby .race-arcade-primary').isDisabled())
        await page.locator('.race-arcade-lobby .race-arcade-danger-link').click()
      } else {
        await page.locator('.race-arcade-lobby .race-arcade-primary').click()
        await page.locator('.race-arcade-countdown').waitFor()
        await capture('countdown')
        await page.locator('.race-arcade-live').waitFor({timeout:15000})
        await capture('live')
        await page.locator('.race-arcade-live .race-arcade-danger-link').click()
      }
      await page.locator('.race-arcade-confirm-actions button').last().click()
      await page.locator('.race-arcade-screen').waitFor({state:'hidden'})
      assert.deepEqual(mutations,(distance!==60?['abort_duel']:['ready_for_duel','abort_duel']).map(name=>'/rest/v1/rpc/'+name))
      assert.deepEqual(failures,[])
      console.log(distance,'ok')
    } catch (error) {
      await capture('failure')
      console.error(failures,mutations)
      throw error
    }
    await page.close()
  }
} finally { await browser.close() }
