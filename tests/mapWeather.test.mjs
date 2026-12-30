import test from 'node:test'
import assert from 'node:assert/strict'
import {weatherCell,fetchWeather} from '../src/lib/mapWeather.ts'

const now=Date.UTC(2026,1,2,14)
const cell='48.8,10.2'
const current={time:now/1000,weather_code:61,wind_speed_10m:17.2,temperature_2m:14.5}
const units={time:'unixtime',weather_code:'wmo code',temperature_2m:'°C',wind_speed_10m:'km/h'}
const request=()=>fetchWeather(cell,new AbortController().signal)
function mock(t,fetcher){
  t.mock.method(Date,'now',()=>now)
  return t.mock.method(globalThis,'fetch',fetcher)
}

test('one-decimal cells normalise the date line, repeated worlds, poles and negative zero',()=>{
  assert.equal(weatherCell(48.761,10.237),cell)
  assert.equal(weatherCell(48.811,-349.79),cell)
  assert.equal(weatherCell(-.02,-.01),'0.0,0.0')
  assert.equal(weatherCell(89.999,361.22),'90.0,1.2')
  for(const lng of [-540,-180.03,-180,179.99,180,540])
    assert.equal(weatherCell(-90,lng),'-90.0,-180.0')
  for(const pair of [[91,1],[-90.01,0],[NaN,1],[0,Infinity],[0,NaN],[0,1e99],['48',10],[0,null]])
    assert.equal(weatherCell(...pair),undefined)
})

test('only the coarse cell and fixed metric fields leave the app, no profile, credentials or referrer',async t=>{
  const fetcher=mock(t,async()=>Response.json({current,current_units:units,latitude:48.761,longitude:10.237}))
  const value=await fetchWeather(weatherCell(48.761,10.237),new AbortController().signal)
  assert.deepEqual(value,{kind:'rain',wind:17.2,temperature:14.5,at:now})
  assert.equal(fetcher.mock.callCount(),1)
  const [url,{signal,...options}]=fetcher.mock.calls[0].arguments
  assert.equal(url,'https://api.open-meteo.com/v1/forecast?latitude=48.8&longitude=10.2&current=weather_code%2Ctemperature_2m%2Cwind_speed_10m&timeformat=unixtime&temperature_unit=celsius&wind_speed_unit=kmh')
  assert.ok(signal instanceof AbortSignal)
  assert.deepEqual(options,{method:'GET',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error'})
})

test('raw coordinates, extra query parameters and noncanonical cells never dispatch a request',async t=>{
  const fetcher=mock(t,async()=>Response.json({current}))
  for(const bad of [null,{},'','48.761,10.237','48.80,10.2','48.8,10.2,','0,0','0.0,-0.0','0.0,180.0',
    '-90.1,0.0','1.0,1.0&x=y','0.0,0.0\n','NaN,NaN','0.0,0.0#foo','https://invalid.example'])
    await assert.rejects(fetchWeather(bad,new AbortController().signal),/Invalid weather cell/)
  assert.equal(fetcher.mock.callCount(),0)
})

test('all supported WMO codes map explicitly, missing or unmapped observations fail closed',async t=>{
  let payload
  mock(t,async()=>({ok:true,json:async()=>payload}))
  for(const [kind,codes] of Object.entries({
    clear:[0,1],clouds:[2],overcast:[3],fog:[45,48],drizzle:[51,53,55,56,57],
    rain:[61,63,65,66,67,80,81,82],snow:[71,73,75,77,85,86],storm:[95,96,99]
  }))for(const weather_code of codes){
    payload={current:{...current,weather_code,wind_speed_10m:0,temperature_2m:-4}}
    assert.deepEqual(await request(),{kind,wind:0,temperature:-4,at:now})
  }
  for(payload of [null,[],{}, {current:null},{current:[]},{current:{}},{error:true,current},
    {current,current_units:null},{current,current_units:{...units,time:'iso8601'}},
    {current,current_units:{...units,temperature_2m:'°F'}},{current,current_units:{...units,wind_speed_10m:'mph'}}])
    await assert.rejects(request(),/Weather unavailable/)
  for(const [key,invalid] of Object.entries({
    weather_code:[undefined,null,false,'61',NaN,1.1,-1,4,50,59,68,76,83,98,100],
    wind_speed_10m:[undefined,null,'15',NaN,Infinity,-.1,401],
    temperature_2m:[undefined,null,'12',NaN,Infinity,-101,66],
    time:[undefined,null,'0',NaN,Infinity,now,now/1000+.1,now/1000-2101,now/1000+121]
  }))for(const value of invalid){
    payload={current:{...current,[key]:value}}
    await assert.rejects(request(),/Weather unavailable/)
  }
  for(const offset of [-2100,120]){
    payload={current:{...current,time:now/1000+offset}}
    assert.equal((await request()).at,now+offset*1000)
  }
})

test('late transport, abort while decoding, HTTP errors and redirects cannot supply a reading',async t=>{
  let reply
  const fetcher=mock(t,async url=>{
    if(!reply)throw new Error('Failure loading '+url)
    return reply
  })
  const first=new AbortController()
  first.abort()
  await assert.rejects(fetchWeather(cell,undefined),{name:'AbortError'})
  await assert.rejects(fetchWeather(cell,first.signal),{name:'AbortError'})
  assert.equal(fetcher.mock.callCount(),0)
  for(reply of [undefined,Response.json({current},{status:503}),new Response('invalid json'),
    {ok:true,redirected:true,json:async()=>({current})}])
    await assert.rejects(request(),{message:'Weather unavailable'})
  for(const decoding of [false,true]){
    const pending=Promise.withResolvers(),started=Promise.withResolvers()
    const next=new AbortController()
    reply=decoding?{ok:true,json:()=>{started.resolve();return pending.promise}}:pending.promise
    const result=fetchWeather(cell,next.signal)
    if(decoding)await started.promise
    next.abort()
    await assert.rejects(result,{name:'AbortError'})
    assert.ok(fetcher.mock.calls.at(-1).arguments[1].signal.aborted)
    pending.resolve(decoding?{current}:Response.json({current}))
  }
})

test('a stalled transport is cancelled at the deadline without aborting its parent',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const pending=Promise.withResolvers()
  const fetcher=mock(t,()=>pending.promise)
  const caller=new AbortController()
  const status=assert.rejects(fetchWeather(cell,caller.signal),/Weather unavailable/)
  t.mock.timers.tick(10000)
  await status
  assert.ok(fetcher.mock.calls[0].arguments[1].signal.aborted)
  assert.ok(!caller.signal.aborted)
  pending.resolve(Response.json({current}))
})
