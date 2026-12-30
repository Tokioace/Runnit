import test from 'node:test'
import assert from 'node:assert/strict'
import {requestChat,takeChat,cancelChatEntry} from '../src/lib/chatEntry.ts'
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
