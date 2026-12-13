// Recovered 1v1 on the normal entry. Intercept all HTTP and WebSocket traffic.
// Use a synthetic PostgREST peer and server clock, not the Street preview API.
import { formatRaceSeconds } from '../src/lib/raceTimeDisplay.ts'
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
  for (const distance of [75,50,60,100]) {
    const paired = distance === 100
    const results = new Map()
    const names = {[host]:'AeroPilot',[peer]:'NeonRush'}
    const duel = {id:'20000000-0000-4000-8000-000000000001',host_user_id:host,challenger_user_id:peer,
      status:'matched',target_distance_m:distance,host_ready:false,challenger_ready:!paired,start_at:null}
    async function participant(actor) {
      const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
      const failures = [], mutations = []
      page.on('pageerror', e=>failures.push(e.message))
      await page.routeWebSocket('**/*', socket=>socket.close())
      await page.addInitScript(([id,denied,name,speed])=>{
        localStorage.setItem('sb-runnit-preview-auth-token', JSON.stringify({
          access_token:'synthetic-'+id,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,
          user:{id,user_metadata:{display_name:name},app_metadata:{provider:'email'},aud:'authenticated'}
        }))
        let start
        const fix = ()=>{
          if (document.querySelector('.race-arcade-live')) start ??= performance.now()
          const m = start===undefined ? 0 : (performance.now()-start)*speed/1000
          return {timestamp:Date.now(),coords:{latitude:10+m/111195,longitude:0,accuracy:3,
            altitude:null,altitudeAccuracy:null,heading:null,speed:null}}
        }
        Object.defineProperty(navigator,'geolocation',{value:{
          getCurrentPosition(cb,fail){setTimeout(()=>denied?fail({code:1}):cb(fix()),0)},
          watchPosition(cb,fail){return setInterval(()=>denied?fail({code:1}):cb(fix()),500)},
          clearWatch(id){clearInterval(id)}
        }})
      },[actor,distance===50,names[actor],actor===host?8:6])
      await page.route('**/*',async route=>{
        const req=route.request(), url=new URL(req.url()), path=url.pathname
        if (url.origin===origin && !path.startsWith('/api/')) {
          const file=resolve(root,req.isNavigationRequest()?'index.html':'.'+path)
          if (file.startsWith(root+sep)) return route.fulfill({path:file}).catch(()=>route.abort())
        }
        if (url.origin==='https://runnit-preview.invalid' && req.headers().authorization==='Bearer synthetic-'+actor) {
          if (req.method()==='GET') {
            if (path==='/rest/v1/duels') return route.fulfill({json:
              url.searchParams.get('id')==='eq.'+duel.id || (url.searchParams.get('status')==='eq.matched' && duel.status==='matched') ? [duel] : []})
            if (path==='/rest/v1/users') return route.fulfill({json:[host,peer].map(id=>({id,username:names[id]}))})
          }
          if (req.method()==='POST') {
            if (['/rest/v1/rpc/get_duels_nearby','/rest/v1/rpc/get_top_ghost_runs'].includes(path)) return route.fulfill({json:[]})
            if (path==='/rest/v1/rpc/duel_server_clock') return route.fulfill({json:Date.now()})
            if (path==='/rest/v1/rpc/get_duel_results' && req.postDataJSON().p_duel_id===duel.id)
              return route.fulfill({json:[...results.values()]})
            mutations.push(path)
            if (req.postDataJSON().p_duel_id===duel.id) {
              if (path==='/rest/v1/rpc/ready_for_duel' && (paired || distance===60)) {
                if (req.headers()['x-client-info']!=='runnit/sprint-60-v1') failures.push('Missing client capability')
                duel[actor===host?'host_ready':'challenger_ready']=true
                if (duel.host_ready && duel.challenger_ready) duel.start_at ??= new Date(Date.now()+10000).toISOString()
                return route.fulfill({json:duel})
              }
              if (paired && path==='/rest/v1/rpc/submit_duel_result' && duel.start_at) {
                const {p_time_ms:time_ms,p_distance_m:distance_m} = req.postDataJSON()
                if (results.has(actor) || !Number.isInteger(time_ms) || time_ms<=0 || Date.now()<Date.parse(duel.start_at))
                  failures.push('Invalid or duplicate finish')
                results.set(actor,{user_id:actor,username:names[actor],time_ms,distance_m})
                if (results.size===2) duel.status='completed'
                // Simulate a lost response after committing the first time.
                return results.size===1 ? route.fulfill({status:502,json:{message:'gateway'}})
                  : route.fulfill({json:results.get(actor)})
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
      const capture = async name=>page.screenshot({path:resolve(output,distance+'-'+(actor===peer?'peer-':'')+name+'.png'),animations:'disabled'})
      try {
        await page.goto(origin+'/map?distance='+distance,{waitUntil:'domcontentloaded'})
        await page.locator('.race-arcade-lobby').waitFor()
        if (distance!==75) await page.locator('.race-arcade-lobby').getByText(names[actor===host?peer:host]).first().waitFor()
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
          if (paired) {
            const finish=page.locator('.race-arcade-finish')
            await finish.waitFor({timeout:30000})
            if (actor===host) {
              await finish.getByText('Deine Zeit ist gespeichert',{exact:true}).waitFor()
              assert.equal(await finish.getAttribute('data-verdict'),'pending')
              assert.equal(await finish.locator('.race-arcade-result-runner.winner').count(),0)
              await capture('waiting')
            }
            await finish.locator('h2').filter({hasText:/DU GEWINNST|2. PLATZ/}).waitFor({timeout:15000})
            await capture('result')
            assert.equal(results.size,2)
            const winner = results.get(host).time_ms < results.get(peer).time_ms ? host : peer
            assert.equal(await finish.locator('h2').innerText(),actor===winner?'DU GEWINNST!':'2. PLATZ')
            for (const row of results.values()) assert.ok((await finish.innerText()).includes(formatRaceSeconds(row.time_ms).replace('.',',')))
            for (const [width,height] of [[320,568],[440,956],[844,390]]) {
              await page.setViewportSize({width,height})
              await capture('result-'+width)
              assert.ok(await finish.evaluate(el=>el.scrollWidth<=el.clientWidth))
              assert.ok(await finish.locator('.race-arcade-result-vs').evaluate(el=>el.clientHeight<40))
              if (width>=390) assert.ok(await finish.locator('.race-arcade-primary').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
            }
            await finish.locator('.race-arcade-primary').click()
            await finish.waitFor({state:'hidden'})
            assert.deepEqual(mutations,['/rest/v1/rpc/ready_for_duel','/rest/v1/rpc/submit_duel_result'])
            assert.deepEqual(failures,[])
            console.log(distance,names[actor],'ok')
            return
          }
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
    }
    await Promise.all((paired?[host,peer]:[host]).map(participant))
    await Promise.all(browser.contexts().map(ctx=>ctx.close()))
  }
} finally { await browser.close() }
