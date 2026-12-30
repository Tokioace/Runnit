import test from 'node:test'
import assert from 'node:assert/strict'
import {newChatPreview,requestChat,takeChat,cancelChatEntry,dismissChat,isChatDismissed} from '../src/lib/chatEntry.ts'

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

test('the bubble opens exactly one currently eligible conversation only on a fresh tap',()=>{
  const s=new AbortController(),peer={id:'a',version:'b',state:'accepted'}
  const thread={peer_id:'a',version:'b',unread:1},inbox={threads:[thread]}
  const open=()=>takeChat(s.signal,[peer],inbox)
  assert.equal(open(),undefined)
  requestChat(s.signal)
  assert.equal(takeChat(new AbortController().signal,[peer],inbox),undefined)
  assert.equal(open(),peer)
  assert.equal(open(),undefined)
  for(const changed of [{version:'stale'},{id:'other'},{state:'blocked'}]){
    requestChat(s.signal)
    assert.equal(takeChat(s.signal,[{...peer,...changed}],inbox),undefined)
  }
  requestChat(s.signal)
  assert.equal(takeChat(s.signal,[peer],{threads:[thread,{...thread,peer_id:'second'}]}),undefined)
  requestChat(s.signal)
  cancelChatEntry(s.signal)
  assert.equal(open(),undefined)
  requestChat(s.signal)
  s.abort()
  assert.equal(open(),undefined)
})
