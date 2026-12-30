import {chatDate,chatTime} from '../src/lib/chatDate.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import ts from 'typescript'

// Render the production UI without browser portrait storage or live network.
const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier))
      specifier+=/\/(RankingUI|AccountSocial|RaceCrest|Runner|AccountChat|ChatLobby|AccountReport|AccountPlans|AccountDuelCheckIn)$/.test(specifier)?'.tsx':'.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(!url.startsWith(root.href))return next(url,context)
    const module=source=>({format:'module',source,shortCircuit:true})
    if(url.endsWith('street/motion/Runner.tsx'))return module('export default function Runner(){return null}')
    if(url.endsWith('lib/supabaseClient.ts'))return module('export const supabase={}')
    if(/\/street\/(api|localClient)\.ts$/.test(url))throw Error('Isolated client imported into account contacts')
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Screen,ContactList}=await import('../src/screens/AccountContacts.tsx')
const {default:ChatLobby,CrewLobby}=await import('../src/screens/ChatLobby.tsx')
const {default:AccountChat,ChatLog,ReportForm}=await import('../src/screens/AccountChat.tsx')
const {appointmentLabel,proposalTimes,PlanSlots,watchPlanBoundary}=await import('../src/screens/AccountPlans.tsx')
hooks.deregister()

const available={id:'private-id',name:'Twilight',version:null,state:'available'}
const states={
  available:['Anfragen','Sperren'], outgoing:['Zurückziehen','Sperren'],
  incoming:['Annehmen','Ablehnen','Sperren'],accepted:['Entfernen','Sperren'],blocked:['Entsperren'],
}
const list=(contacts,options={})=>renderToStaticMarkup(h(ContactList,{contacts,busy:false,...options}))

test('each rendered row offers only transitions applicable to its own state',()=>{
  for(const [state,allowed] of Object.entries(states)){
    const html=list([{...available,state,version:'private-revision'}])
    assert.equal((html.match(/<button /g)??[]).length,allowed.length)
    for(const action of allowed)assert.ok(html.includes(action),state+' needs '+action)
    assert.doesNotMatch(html,/private-|Bestätigen|Chat|Einladen/)
    assert.match(html,/<bdi>Twilight<\/bdi>/)
  }
  assert.match(list([]),/abgeschlossenen Duellen/)
})

test('destructive contact actions start collapsed while messaging and planning stay accessible',()=>{
  const html=list([{...available,state:'accepted'}],{openChat(){},openPlan(){}});
  const [direct,more]=html.split('<details');
  assert.match(direct,/>Chat<.*>1v1 planen</);
  assert.doesNotMatch(direct,/Sperren|Entfernen/);
  assert.match(more,/Weitere Aktionen für Twilight.*Entfernen.*Sperren/);
  assert.doesNotMatch(more.split('>')[0],/open/);
});

test('the confirmation belongs to a specific response object, even for duplicate names',()=>{
  const same={...available,id:'private-second'}
  const confirmation={peer:same,action:'block'}
  const html=list([available,same],{confirmation})
  assert.equal(html.match(/Bestätigen/g)?.length,1)
  assert.match(html,/Anfragen sind in beide Richtungen gesperrt/)
  assert.match(html,/Duelle und Ranglisten bleiben sichtbar/)
  assert.doesNotMatch(html,/private-/)
  assert.doesNotMatch(list([available,{...same}],{confirmation}),/Bestätigen/)
  const pending=list([same],{confirmation,busy:true})
  assert.equal(pending.match(/disabled=/g)?.length,2)
})

test('expired sessions cannot render contact controls or private data',()=>{
  const render=session=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=contacts'},
    h(Screen,{userId:'private-owner',session})))
  assert.equal(render(AbortSignal.abort()),'')
  const html=render(new AbortController().signal)
  assert.match(html,/Duellbilanz/)
  assert.match(html,/Chat-Lobby/)
  assert.doesNotMatch(html,/chat-lobby-row|Aktualisieren/)
  assert.doesNotMatch(html,/private-|Bestätigen|Anfragen/)
})

test('only confirmed contacts can open chat, removal warns both parties lose the conversation',()=>{
  const peer={...available,state:'accepted',version:'private-revision'}
  for(const state of Object.keys(states)){
    const html=list([{...peer,state}],{openChat:()=>{}})
    assert.equal(html.includes('>Chat</button>'),state==='accepted')
  }
  for(const action of ['remove','block']){
    const html=list([peer],{confirmation:{peer,action}})
    assert.match(html,/Chat wird für beide gelöscht/)
  }
})

for(const senders of [0,1,2])test('lobby renders a choice and no conversation for '+senders+' unread senders',()=>{
  const contacts=['Aero','Nova','Sprint','Blocked'].map((name,i)=>({
    id:'private-'+i,version:'private-v'+i,state:i===3?'blocked':'accepted',name,
  }))
  const threads=contacts.slice(1,1+senders).map(peer=>({peer_id:peer.id,version:peer.version,unread:2,plan:false}))
  const inbox={threads,unread:senders*2,plans:0,requests:0,preview:'private-preview'}
  const html=renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=contacts&open=inbox'},
    h(ChatLobby,{contacts,inbox,userId:'private-owner',busy:false,error:'',refresh:()=>{},openChat:()=>assert.fail()})))
  assert.match(html,/data-inbox-ready/)
  assert.match(html,/href="\/rivals\?tab=contacts"/)
  assert.match(html,/href="\/rivals\?tab=crew&amp;open=inbox"/)
  assert.doesNotMatch(html,/private-|Blocked|chat=1|account-chat|textarea/)
  const rows=html.match(/<button[^>]*class="[^"]*chat-lobby-row[^"]*"[^>]*>.*?<\/button>/g)??[]
  assert.equal(rows.length,3)
  const names=rows.map(row=>row.match(/<bdi>([^<]+)<\/bdi>/)?.[1])
  assert.deepEqual(names.slice().sort(),['Aero','Nova','Sprint'])
  assert.deepEqual(names.slice(0,senders).sort(),['Nova','Sprint'].slice(0,senders))
  rows.forEach((row,i)=>assert.equal(/<strong[^>]*>2 neu<\/strong>/.test(row),i<senders))
})

test('crew lobby offers only active groups that include this runner, with no membership actions',()=>{
  const member=(id,state)=>({id:'private-'+id,name:id,state})
  const self=member('viewer','owner'),other=member('Pilot','member'),pending=member('Invitee','invited')
  const owner=member('Nova','owner')
  const crew=(id,title,role,...members)=>({id:'private-'+id,revision:'private-v'+id,title,role,members})
  const crews=[
    crew(1,'Sky & Street','owner',self,other,pending),
    {...crew(2,'Fast Lane','member',owner,member('viewer','member')),can_report:true},
    crew(3,'Private Crew','invited',owner),
    crew(4,'Solo Team','owner',self),
    crew(5,'Still Waiting','owner',self,pending),
    // A cached group belonging to another login must not become selectable.
    crew(6,'Former Team','member',owner,other),
  ]
  const html=renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=crew&open=inbox'},
    h(CrewLobby,{userId:self.id,crews,busy:false,error:'',refresh:()=>{},openChat:()=>assert.fail()})))
  assert.match(html,/class="[^"]*chat-lobby"/)
  assert.match(html,/data-inbox-ready/)
  assert.match(html,/href="\/rivals\?tab=crew"/)
  assert.match(html,/href="\/rivals\?tab=contacts&amp;open=inbox"/)
  const rows=html.match(/<button[^>]*class="[^"]*chat-lobby-crew[^"]*"[^>]*>.*?<\/button>/g)??[]
  assert.equal(rows.length,2)
  // The title and the owner's name can each have an isolated direction.
  const owned=rows.find(row=>row.includes('<bdi>Sky &amp; Street</bdi>'))
  const joined=rows.find(row=>row.includes('<bdi>Fast Lane</bdi>'))
  assert.match(owned,/<small>2 Runner.*Du leitest/)
  assert.match(joined,/<small>2 Runner.*<bdi>Nova<\/bdi>/)
  assert.doesNotMatch(html,/private-|Invitee|Private Crew|Solo Team|Still Waiting|Former Team|Annehmen|Ablehnen|chat=1|textarea/)
})

test('a chat opened from the lobby keeps a distinct Back destination without exposing the peer',()=>{
  const peer={...available,state:'accepted',version:'private-revision'}
  for(const fromLobby of [false,true]){
    const html=renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=contacts&chat=1'},
      h(AccountChat,{peer,userId:'private-owner',session:new AbortController().signal,fromLobby})))
    assert.ok(html.includes('href="/rivals?tab=contacts'+(fromLobby?'&amp;open=inbox':'')+'"'))
    assert.doesNotMatch(html,/private-/)
  }
})

test('private messages render oldest first as plain text without sender ids or nonces',()=>{
  const peer={...available,state:'accepted',version:'private-revision'}
  const first={sender_id:peer.id,sent_at:'2026-03-15T06:00:00.000Z',text:'<img src=x>hello',client_id:'private-nonce',id:1}
  const last={...first,sender_id:'private-owner',id:2,text:'Bis morgen 🏁'}
  const html=renderToStaticMarkup(h(ChatLog,{userId:'private-owner',peer,messages:[last,first]}))
  assert.doesNotMatch(html,/Twilight|>Du<|ar-author/)
  assert.equal(html.match(/<time dateTime="[^"]+">\d{2}:\d{2}</gi)?.length,2)
  assert.match(html,/soc-post own/)
  assert.match(html,/&lt;img src=x&gt;hello/)
  assert.ok(html.indexOf('hello')<html.indexOf('🏁'))
  assert.doesNotMatch(html,/private-|<img|<script|href="http/)
})

test('only the confirmed peer message offers a report, even with duplicate sender nonces',()=>{
  const peer={...available,state:'accepted',version:'private-revision'}
  const first={sender_id:peer.id,sent_at:'2026-03-15T06:00:00.000Z',text:'hello',client_id:'private-nonce',id:1}
  const mine={...first,sender_id:'private-owner',id:2}
  const render=(messages,report)=>renderToStaticMarkup(h(ChatLog,{userId:'private-owner',peer,messages,report}))
  assert.doesNotMatch(render([mine],()=>{}),/Nachricht melden/)
  assert.doesNotMatch(render([first]),/Nachricht melden/)
  const html=render([mine,first],()=>{})
  assert.equal(html.match(/aria-label="Nachricht melden"/g)?.length,1)
  assert.match(html,/class="chat-sender chat-avatar" aria-label="Nachricht melden"/)
  assert.doesNotMatch(html,/lucide-flag|soc-report/)
  assert.doesNotMatch(html,/private-/)
})

test('report confirmation shows one escaped message, retention, block and erasure before opt-in',()=>{
  const message={text:'<svg onload=bad()>',id:1,client_id:'private-nonce',sender_id:'private-peer'}
  const html=renderToStaticMarkup(h(ReportForm,{message,submit:()=>assert.fail(),cancel:()=>assert.fail()}))
  assert.match(html,/&lt;svg onload=bad\(\)&gt;/)
  assert.doesNotMatch(html,/private-|<textarea|<input|<script/)
  assert.match(html,/30 Tage/)
  assert.match(html,/für euch beide gelöscht/)
  assert.match(html,/Abbrechen/)
  assert.match(html,/<button[^>]*disabled=""[^>]*>Melden und sperren/)
  assert.equal(html.match(/<option /g)?.length,5)
  for(const reason of ['spam','abuse','threat','other'])assert.ok(html.includes('value="'+reason+'"'))
})

test('only accepted contacts can open a private appointment without disclosing keys',()=>{
 for (const state of Object.keys(states)) {
  const html=list([{...available,state,version:'private-revision'}],{openPlan:()=>{}})
  assert.equal(html.includes('1v1 planen'),state==='accepted')
  assert.doesNotMatch(html,/private-id|private-revision/)
 }
})
test('appointment inputs are distinct future instants, never normalized invalid calendar dates',()=>{
 const now=new Date('2026-12-14T12:00').getTime()
 const values=['2026-12-16T18:00','2026-12-15T12:00','2026-12-16T17:00','2027-01-01T19:50']
 assert.deepEqual(proposalTimes(values,now),values.map(v=>new Date(v).getTime()).sort((a,b)=>a-b))
 for(const bad of [[],[''],[values[1],values[1]],['2026-12-14T12:00'],['2027-02-29T12:00'],
  ['2027-01-01T12:00Z'],['2028-01-01T18:00'],[...values,'2027-01-03T12:00']])
  assert.equal(proposalTimes(bad,now),null)
})

test('Berlin proposals skip the missing spring hour and preserve local midnight',()=>{
  const previous=process.env.TZ
  try {
    process.env.TZ='Europe/Berlin'
    const now=Date.UTC(2027,2,27,20)
    assert.equal(proposalTimes(['2027-03-28T02:30'],now),null)
    assert.deepEqual(proposalTimes(['2027-03-29T00:00','2027-03-28T23:59','2027-03-28T03:00','2027-03-28T01:59'],now),[
      Date.UTC(2027,2,28,0,59),Date.UTC(2027,2,28,1,0),Date.UTC(2027,2,28,21,59),Date.UTC(2027,2,28,22,0)
    ])
  } finally {
    if(previous===undefined)delete process.env.TZ
    else process.env.TZ=previous
  }
})

test('the German appointment label preserves the native local date and minute',()=>{
  assert.equal(appointmentLabel(''),'Datum und Uhrzeit wählen')
  assert.equal(appointmentLabel('2027-03-29T18:05'),'29.03.2027 · 18:05 Uhr')
  assert.equal(appointmentLabel('2027-03-29T00:00'),'29.03.2027 · 00:00 Uhr')
  for(const value of ['2027-03-29','2027-03-29T18:05:30','2027-03-29T18:05Z','29.03.2027 18:05'])
    assert.equal(appointmentLabel(value),null)
})

test('60 m invitation retires only the elapsed option and ignores a delayed tap without sending',t=>{
  const start=Date.UTC(2026,11,17,12)
  t.mock.timers.enable({apis:['Date','setTimeout'],now:start})
  const plan={id:'private-plan',host_id:'private-host',revision:'private-revision',
    distance:60,slot:null,slots:[start+1000,start+60000]}
  let now=start
  const calls=[]
  const props=()=>({plan,now,mine:false,disabled:false,tick:at=>{now=at},request:value=>calls.push(value)})
  const render=()=>renderToStaticMarkup(h(PlanSlots,props()))
  const buttons=()=>PlanSlots(props()).flatMap(row=>row.props.children.filter(child=>child?.type==='button'))
  const first=buttons()[0]
  assert.equal(render().match(/Zusagen/g)?.length,2)
  watchPlanBoundary(plan,now,props().tick)
  t.mock.timers.tick(999)
  assert.equal(now,start)
  t.mock.timers.tick(1)
  assert.equal(now,start+1000)
  assert.match(render(),/Abgelaufen/)
  assert.equal(render().match(/Zusagen/g)?.length,1)
  assert.doesNotMatch(render(),/private-/)
  // Simulate a delayed redraw by invoking the original button handler.
  now=start
  first.props.onClick()
  assert.equal(now,start+1000)
  assert.deepEqual(calls,[])
  buttons()[0].props.onClick()
  assert.deepEqual(calls,[{action:'accept',plan,slot:start+60000}])
  assert.equal(calls[0].plan,plan)
})

test('a confirmed slot keeps its strict check-in window and cleanup stops deferred redraws',t=>{
  const start=Date.UTC(2026,11,17,12)
  t.mock.timers.enable({apis:['Date','setTimeout'],now:start})
  const plan={distance:60,slot:start+3600000,slots:[start+10,start+3600000]}
  const ticks=[]
  const stop=watchPlanBoundary(plan,start,at=>ticks.push(at))
  t.mock.timers.tick(1)
  assert.deepEqual(ticks,[start+1])
  stop()
  t.mock.timers.tick(7199998)
  const cancel=watchPlanBoundary(plan,Date.now(),at=>ticks.push(at))
  cancel()
  t.mock.timers.tick(1)
  assert.deepEqual(ticks,[start+1])
})

test('an inbox counter belongs to exactly one accepted contact revision and never reveals IDs',()=>{
  const contact={...available,state:'accepted',version:'private-revision'}
  const thread={peer_id:contact.id,version:contact.version,unread:2,plan:true}
  const render=(peer,row)=>list([peer],{inbox:{requests:1,plans:1,unread:row.unread,threads:[row]}})
  const html=render(contact,thread)
  assert.match(html,/class="ar-inbox"/)
  assert.match(html,/>2 neu</)
  assert.match(html,/>Termin</)
  assert.doesNotMatch(html,/private-/)
  assert.match(render(contact,{...thread,unread:147}),/>99\+ neu</)
  for(const peer of [{...contact,version:'other'},{...contact,id:'other'},
      {...contact,state:'blocked'},{...contact,state:'incoming'},available]){
    assert.doesNotMatch(render(peer,thread),/ar-inbox|2 neu|Termin/)
  }
})

test('inbox filters and appointment shortcut use only revision-matched contacts, never summary totals or names',()=>{
  const peer={...available,state:'accepted',version:'private-a'}
  const other={...peer,id:'private-second',version:'private-b'}
  const request={...other,state:'incoming'}
  const alert={peer_id:peer.id,version:peer.version,unread:2,plan:true}
  const render=(contacts,threads,extras={})=>list(contacts,{openPlan:()=>assert.fail(),
    inbox:{requests:1,plans:1,unread:2,threads},...extras})
  const full=render([peer,other],[alert])
  assert.match(full,/aria-label="Postfach filtern"/)
  assert.match(full,/aria-pressed="true">Alle</)
  assert.match(full,/Ungelesen/)
  assert.match(full,/Termine/)
  assert.doesNotMatch(full,/private-|>Anfragen</)
  assert.equal(full.match(/Termin öffnen/g)?.length,1)
  assert.equal(full.match(/1v1 planen/g)?.length,1)
  for(const stale of [{...alert,version:other.version},{...alert,peer_id:other.id}]){
    assert.doesNotMatch(render([peer,other],[stale]),/Postfach filtern|Ungelesen|Termine|Termin öffnen/)
  }
  const pending=render([peer,request],[alert],{confirmation:{peer:request,action:'accept'}})
  assert.match(pending,/disabled="" aria-pressed="false">Anfragen</)
  assert.match(pending,/disabled="" aria-pressed="false">Ungelesen</)
  assert.equal(pending.match(/Bestätigen/g)?.length,1)
})

test('private and Crew status is a plain icon inside the message, with no control or detail view',()=>{
  const peer={...available,state:'accepted',version:'private-revision'}
  const crew={members:[peer]}
  const sent={sender_id:'private-owner',sent_at:'2026-03-15T06:00:00.000Z',text:'Hi',client_id:'private-sent',id:1}
  for(const thread of [{peer},{crew}]){
    const html=renderToStaticMarkup(h(ChatLog,{...thread,userId:'private-owner',messages:[sent],
      pending:{clientId:'private-queued',text:'Bis morgen'}}))
    assert.match(html,/class="chat-body"[^>]*>Hi<\/span><span class="chat-meta"><time [^>]+>\d{2}:\d{2}<\/time><span class="chat-receipt" data-state="sent" role="img" aria-label="Gesendet"/)
    assert.match(html,/Bis morgen<\/span><span class="chat-meta"><time [^>]+>\d{2}:\d{2}<\/time><span class="chat-receipt" data-state="pending" role="img" aria-label="Wird gesendet"/)
    assert.equal(html.includes('class="ar-author"'),false)
    assert.equal(html.match(/<time /g)?.length,2)
    assert.doesNotMatch(html,/<dialog|<button|tabindex|aria-haspopup|private-/i)
  }
})

test('private and Crew dates group confirmed messages by the local calendar including midnight and year changes',()=>{
  const peer={...available,state:'accepted',version:'private-revision'}
  const dates=[new Date(2021,10,9,9,10),new Date(2021,10,9,23,59),new Date(2021,10,10,0,1),
    new Date(2021,11,31,23,58),new Date(2022,0,1,0,2)]
  const messages=dates.map((at,i)=>({sender_id:i%2?'private-owner':peer.id,sent_at:at.toISOString(),text:'Text '+i,
    id:i+1,client_id:'private-'+i})).reverse()
  for(const thread of [{peer},{crew:{members:[peer]}}]){
    const html=renderToStaticMarkup(h(ChatLog,{...thread,userId:'private-owner',messages}))
    assert.deepEqual(Array.from(html.matchAll(/class="chat-day" role="separator" aria-label="([^"]+)"/g),m=>m[1]),
      ['Di., 9. Nov. 2021','Mi., 10. Nov. 2021','Fr., 31. Dez. 2021','Sa., 1. Jan. 2022'])
    assert.ok(html.indexOf('Text 1')<html.indexOf('Mi.,') && html.indexOf('Mi.,')<html.indexOf('Text 2'))
    assert.doesNotMatch(html,/lucide-flag|soc-report/)
  }
})

test('chat day labels use local calendar days through daylight saving, with full dates from day seven',()=>{
  const now=new Date(2026,2,31,0,1)
  assert.equal(chatDate(new Date(2026,2,31,0,0),now),'Heute')
  assert.equal(chatDate(new Date(2026,2,30,23,59),now),'Gestern')
  assert.equal(chatDate(new Date(2026,2,29,23,59),now),'Sonntag')
  assert.equal(chatDate(new Date(2026,2,25,11),now),'Mittwoch')
  assert.equal(chatDate(new Date(2026,2,24,23,59),now),'Di., 24. März 2026')
  assert.equal(chatTime(now),'00:01')
})
