import test from 'node:test'
import assert from 'node:assert/strict'
import {getEventListeners} from 'node:events'
import {readFileSync} from 'node:fs'
import {watchPodiumLooks,confirmedLeaders} from '../src/lib/podiumLookRefresh.ts'
import {decodePodiumLook} from '../src/db/sprintPages.ts'
import {rankedOpponent} from '../src/db/homeStandings.ts'

const look=Array(12).fill(0)
const region={p_scope:'city',p_country:'DE',p_city:'osm:N:12'}
const initial=[1,2,3].map(rank=>({
  rank,id:'id'+rank,name:'R'+rank,ms:7200+rank,look:rank===2?undefined:decodePodiumLook(look),
}))
function fixture(t,edit,leaders=initial,scope=region) {
  t.mock.timers.enable({apis:['setTimeout']})
  const calls=[],updates=[],verified=[],session=new AbortController()
  let visible=true
  const client={rpc(name,args) {
    calls.push({name,args})
    return {abortSignal:async signal=>{
      calls.at(-1).signal=signal
      const rows=Array.from({length:100},(_,i)=>({
        rank_position:i+1,user_id:'id'+(i+1),username:'renamed '+i,metric_value:8000+i,
        races_count:2,wins_count:1,look:i===0||i===2?look:null,
      }))
      const data={total:291,revision:'a'.repeat(32),rows}
      await edit?.(data,calls.length)
      return {data,error:null}
    }}
  }}
  const stop=watchPodiumLooks(client,leaders,60,scope,session.signal,(rows,ok)=>{
    updates.push(rows)
    verified.push(ok)
  },()=>visible)
  t.after(stop)
  return {calls,updates,verified,session,stop,hide(){visible=false},async tick(ms) {
    t.mock.timers.tick(ms)
    await new Promise(resolve=>setImmediate(resolve))
  }}
}
test('visible regional checks validate just page zero, with no change notification for identical looks',async t=>{
  const {calls,updates,tick,stop,session}=fixture(t)
  await tick(29999)
  assert.equal(calls.length,0)
  await tick(1)
  await tick(30000)
  assert.equal(calls.length,2)
  for(const {name,args} of calls){
    assert.equal(name,'list_runnit_sprint_page')
    assert.deepEqual(args,{...region,p_distance_m:60,p_offset:0})
  }
  assert.deepEqual(updates,[])
  stop()
  await tick(120000)
  assert.equal(calls.length,2)
  assert.equal(getEventListeners(session.signal,'abort').length,0)
})

test('only changed looks are replaced, retaining original places, names, times and unchanged object identities',async t=>{
  const {calls,updates,verified,tick}=fixture(t,(data,n)=>{
    data.rows[1].look=look.with(1,1)
    data.rows[2].look=null
    if(n===3) for(const row of data.rows) row.look=null
  })
  await tick(30000)
  const [next]=updates
  assert.equal(next[0],initial[0])
  assert.deepEqual(next[1],{...initial[1],look:decodePodiumLook(look.with(1,1))})
  assert.deepEqual(next[2],{...initial[2],look:undefined})
  assert.ok(initial[2].look)
  await tick(30000)
  assert.equal(updates.length,1)
  await tick(30000)
  assert.deepEqual(updates[1],confirmedLeaders(initial))
  assert.deepEqual(verified,[true,true])
  await tick(120000)
  assert.equal(calls.length,3)
})

for (const [failure,edit] of [
  ['a replacement',d=>d.rows[0].user_id='new'],
  ['changed order',d=>{d.rows[0].user_id='id2';d.rows[1].user_id='id1'}],
  ['missing bronze',d=>{d.rows.length=d.total=2}],
  ['a malformed look',d=>d.rows[2].look=[1]],
  ['an incomplete page',d=>d.rows.pop()],
  ['a transport error',()=>{throw Error('offline')}],
]) test(failure+' retires every public look until a new full read',async t=>{
  const {calls,updates,verified,tick}=fixture(t,edit)
  await tick(30000)
  await tick(90000)
  assert.deepEqual(updates,[confirmedLeaders(initial)])
  assert.deepEqual(verified,[false])
  assert.equal(calls.length,1)
})

for (const outcome of ['timeout','session','unmount','hidden']) test(outcome+' discards even a late successful check',async t=>{
  const late=Promise.withResolvers()
  const {calls,updates,tick,stop,session,hide}=fixture(t,()=>late.promise)
  await tick(30000)
  assert.equal(calls[0].signal.aborted,false)
  if (outcome==='timeout') await tick(15000)
  if (outcome==='session') session.abort()
  if (outcome==='unmount') stop()
  if (outcome==='hidden') hide()
  if (outcome!=='hidden') assert.equal(calls[0].signal.aborted,true)
  late.resolve()
  await tick(1)
  await tick(120000)
  assert.deepEqual(updates,outcome==='unmount'?[]:[confirmedLeaders(initial)])
  assert.equal(calls.length,1)
  assert.equal(getEventListeners(session.signal,'abort').length,0)
})

test('no public looks means no timer and no session listener',async t=>{
  const {tick,calls,updates,session}=fixture(t,null,confirmedLeaders(initial))
  assert.equal(getEventListeners(session.signal,'abort').length,0)
  await tick(120000)
  assert.deepEqual([calls,updates],[[],[]])
})

test('a backgrounded view does not dispatch a new request',async t=>{
  const {tick,calls,updates,hide}=fixture(t)
  hide()
  await tick(30000)
  assert.deepEqual(updates,[confirmedLeaders(initial)])
  assert.equal(calls.length,0)
})

test('regional selection survives a refresh, never crosses a competition or login, and does not fall back on withdrawal',()=>{
  const screen=readFileSync(new URL('../src/screens/LeaderboardScreen.tsx',import.meta.url),'utf8')
  const resolve=new Function('ctx','selected',
    'const {userId,tab,metric,distance,legacyTotals,regional,query,sessionSignal,revision}=ctx;'+
    ['comparisonKey','boardKey','chosen'].map(key=>'const '+key+'='+screen.split('const '+key+'=')[1].split(';')[0]+';').join('')+
    'return {comparisonKey,boardKey,chosen}')
  const ctx={userId:'id3',tab:'records',metric:'times',distance:60,legacyTotals:false,regional:true,
    query:{scope:'city',countryCode:'DE',cityId:'osm:N:12'},sessionSignal:new AbortController().signal,revision:0}
  const before=resolve(ctx)
  const selection={key:before.comparisonKey,session:ctx.sessionSignal,id:'id1'}
  const {chosen,boardKey}=resolve({...ctx,revision:2},selection)
  assert.notEqual(boardKey,before.boardKey)
  assert.equal(chosen,'id1')
  assert.equal(rankedOpponent({scores:initial,mine:initial[2]},chosen),initial[0])
  assert.equal(rankedOpponent({scores:initial.slice(1),mine:initial[2]},chosen),undefined)
  for(const change of [{userId:'other'},{sessionSignal:new AbortController().signal},{tab:'ladder'},
    {metric:'speed'},{distance:100},{query:{...ctx.query,cityId:'osm:N:10'}},{query:{scope:'global'}}])
    assert.equal(resolve({...ctx,...change},selection).chosen,undefined)
})

test('the rendered podium hides public snapshots immediately and preserves the exact viewer and rival rows',async()=>{
  // Exercise the real render branch without mounting the WebGL studio.
  const {default:ts}=await import('typescript')
  const {default:React}=await import('react')
  const {renderToStaticMarkup}=await import('react-dom/server')
  const source=readFileSync(new URL('../src/screens/AccountRankings.tsx',import.meta.url),'utf8')
  const code=ts.transpileModule(source.slice(source.indexOf('const foreground=')),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React},
  }).outputText
  let rendered,lastCheck
  const document={visibilityState:'visible'},navigator={onLine:true}
  const create=new Function('React','useState','useEffect','RankingPodium','confirmedLeaders','document','navigator',
    code+'\nreturn LivePodium')
  const Live=create(React,()=>React.useState(lastCheck),React.useEffect,props=>{rendered=props;return null},confirmedLeaders,document,navigator)
  const show=props=>{
    renderToStaticMarkup(React.createElement(Live,{leaders:initial,mine:initial[2],rival:initial[0],time:row=>row,...props}))
    assert.equal(rendered.mine,rendered.leaders[2])
    assert.equal(rendered.rival,rendered.leaders[0])
    assert.equal(rendered.time(rendered.mine),initial[2])
    return rendered.leaders.filter(row=>row.look).length
  }
  assert.equal(show({}),2)
  assert.equal(rendered.unchecked,false)
  lastCheck={source:initial,rows:confirmedLeaders(initial),verified:false}
  assert.equal(show({}),0)
  assert.equal(rendered.unchecked,true)
  lastCheck.verified=true
  assert.equal(show({}),0)
  assert.equal(rendered.unchecked,false)
  lastCheck=undefined
  assert.equal(show({suspended:true}),0)
  assert.equal(rendered.unchecked,true)
  assert.equal(show({session:AbortSignal.abort()}),0)
  document.visibilityState='hidden'
  assert.equal(show({}),0)
  document.visibilityState='visible'
  navigator.onLine=false
  assert.equal(show({}),0)
  assert.equal(rendered.unchecked,true)
})
