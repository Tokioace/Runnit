import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {newChatPreview,chatLobbyRows,dismissChat,isChatDismissed} from '../src/lib/chatEntry.ts'

test('reading elsewhere can offset a new message with the same preview, even while the orb is dismissed',()=>{
  const {signal}=new AbortController()
  let sounds=0
  const show=(unread,latestUs,preview)=>newChatPreview(signal,{unread,latestUs,preview},()=>sounds++)
  assert.equal(show(2,100,'Bereit?'),true)
  dismissChat(signal)
  assert.equal(show(2,100,'Bereit?'),false)
  assert.equal(show(2,100,'Anderer Vorschautext'),false)
  assert.equal(isChatDismissed(signal),true)
  assert.equal(show(2,101,'Bereit?'),true)
  assert.equal(isChatDismissed(signal),false)
  assert.equal(sounds,1)
  dismissChat(signal)
  assert.equal(show(1,98),false)
  assert.equal(show(0,0),false)
  assert.equal(show(2,101),false)
  assert.equal(isChatDismissed(signal),true)
  assert.equal(show(1,102),false) // private text disabled, count decreased
  assert.equal(isChatDismissed(signal),false)
  assert.equal(sounds,2)
})

test('dismissing survives remounts, reconnects and reads, then only a new incoming count restores it',()=>{
  const first=new AbortController(),second=new AbortController()
  const session=first.signal
  let sounds=0
  const next=unread=>newChatPreview(session,unread==null?undefined:{unread},()=>sounds++)
  next(3)
  dismissChat(session)
  for(const unread of [3,null,3,2,0,0]){
    next(unread)
    assert.ok(isChatDismissed(session))
  }
  assert.equal(isChatDismissed(second.signal),false)
  assert.equal(sounds,0)
  next(1)
  assert.equal(isChatDismissed(session),false)
  assert.equal(sounds,1)
  dismissChat(session)
  first.abort()
  assert.equal(isChatDismissed(session),false)
  next(2)
  assert.equal(sounds,1)
})

test('hiding before the initial read does not treat an old inbox as an arrival',()=>{
  const {signal}=new AbortController()
  dismissChat(signal)
  let sounds=0
  const snapshot=unread=>newChatPreview(signal,{unread},()=>sounds++)
  snapshot(3)
  snapshot(3)
  assert.ok(isChatDismissed(signal))
  assert.equal(sounds,0)
  snapshot(4)
  assert.equal(isChatDismissed(signal),false)
  assert.equal(sounds,1)
})

test('arrival chimes once on fresh increases even with private text previews off',()=>{
  const session=new AbortController()
  let count=0
  for(const unread of [4,4,0,1,1,3,2,2])
    assert.equal(newChatPreview(session.signal,{unread},()=>count++),false)
  session.abort()
  newChatPreview(session.signal,{unread:10},()=>count++)
  assert.equal(count,2)
})

test('only an increase in this login can display a preview, never a remount or missing snapshot',()=>{
  const first=new AbortController(),second=new AbortController()
  const update=(unread,preview='Sprint?')=>newChatPreview(first.signal,{unread,preview})
  assert.equal(update(2),true)
  assert.equal(newChatPreview(first.signal,undefined),false)
  assert.equal(update(2),false)
  assert.equal(update(3),true)
  assert.equal(update(1),false)
  assert.equal(newChatPreview(first.signal,{unread:2}),false)
  assert.equal(update(2),false)
  assert.equal(newChatPreview(first.signal,{unread:0}),false)
  assert.equal(update(2),true)
  assert.equal(newChatPreview(second.signal,{unread:2,preview:'Neu'}),true)
  first.abort()
  assert.equal(update(3),false)
})

const contacts=Object.freeze(['a','b','c'].map(id=>Object.freeze({id,name:'Runner',state:'accepted',version:'v'+id})))
const thread=(peer,unread)=>({peer_id:peer.id,version:peer.version,unread,plan:!unread})
const snapshot=(...threads)=>Object.freeze({requests:0,plans:threads.filter(t=>t.plan).length,
  threads:Object.freeze(threads.map(t=>Object.freeze(t))),unread:threads.reduce((n,t)=>n+t.unread,0)})

test('the lobby keeps all accepted contacts with zero, one or several senders, unread first',()=>{
  const [a,b,c]=contacts
  for(const inbox of [undefined,snapshot(),snapshot(thread(a,0))]){
    const rows=chatLobbyRows(contacts,inbox)
    assert.deepEqual(rows.map(row=>row.unread),[0,0,0])
    assert.deepEqual(new Set(rows.map(row=>row.peer)),new Set(contacts))
  }
  const one=chatLobbyRows(contacts,snapshot(thread(a,0),thread(c,2)))
  assert.equal(one.length,3)
  assert.equal(one[0].peer,c)
  assert.deepEqual(one.map(row=>row.unread),[2,0,0])
  const many=chatLobbyRows(contacts,snapshot(thread(c,5),thread(b,2)))
  assert.deepEqual(many[2],{peer:a,unread:0})
  assert.equal(many.length,3)
  assert.equal(many.find(r=>r.peer===c).unread,5)
  assert.equal(many.find(r=>r.peer===b).unread,2)
})

test('old inbox versions, duplicate names and removed or blocked contacts cannot expose a badge',()=>{
  const [a,b,c]=contacts
  const inbox=snapshot(thread(a,1),thread(b,3),thread(c,4))
  const replaced={...a,version:'fresh'}
  for(const state of ['available','outgoing','incoming','blocked']){
    const peers=[replaced,{...b,state,version:state==='available'?null:b.version}]
    assert.deepEqual(chatLobbyRows(peers,inbox),[{peer:replaced,unread:0}])
  }
  assert.deepEqual(chatLobbyRows([{...a,version:null}],inbox),[])
  assert.deepEqual(chatLobbyRows([],inbox),[])
  assert.deepEqual(chatLobbyRows([b],inbox),[{peer:b,unread:3}])
  assert.deepEqual(chatLobbyRows([b]),[{peer:b,unread:0}])
})

// Run the actual lobby controls with duplicate display names. Rendering,
// filtering and Back must never act as a tap on a conversation.
const lobby=ts.transpileModule(readFileSync(new URL('../src/screens/ChatLobby.tsx',import.meta.url),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
}).outputText
for(const source of ['fromChatOrb','fromHome','fromRivals',null])test('only an explicit row tap opens chat, Back from '+(source??'link'),()=>{
  const opened=[],navigation=[],buttons=[],exports={}
  let unreadOnly=false
  const jsx=(type,props)=>{if(typeof type==='function')return type(props);if(type==='button')buttons.push(props)}
  const deps={
    '../hooks/useChatReceipts':{useCrewInbox:()=>undefined},
    react:{useState:()=>[unreadOnly,next=>{unreadOnly=next}]},
    'react/jsx-runtime':{jsx,jsxs:jsx},'../lib/chatEntry':{chatLobbyRows},
    'react-router-dom':{useNavigate:()=>(...args)=>navigation.push(args),useLocation:()=>({state:source?{[source]:true}:null})},
  }
  runInNewContext(lobby,{exports,require:name=>deps[name]??{}})
  const render=()=>{
    buttons.length=0
    exports.default({userId:'owner',contacts,inbox:snapshot(thread(contacts[2],4)),
      busy:false,error:'',refresh:()=>assert.fail(),openChat:peer=>opened.push(peer)})
    return buttons.filter(b=>b.className==='chat-lobby-row')
  }
  const all=render()
  assert.equal(all.length,3)
  buttons.find(b=>b.children?.[0]==='Ungelesen').onClick()
  const filtered=render()
  assert.equal(filtered.length,1)
  assert.deepEqual(opened,[])
  assert.deepEqual(navigation,[])
  filtered[0].onClick()
  assert.equal(opened.length,1)
  assert.equal(opened[0],contacts[2])
  buttons.find(b=>b['aria-label']==='Zurück').onClick()
  assert.deepEqual(structuredClone(navigation),source?[[-1]]:[['/rivals?tab=contacts',{replace:true}]])
  assert.equal(opened.length,1)
})
