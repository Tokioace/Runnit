import test from 'node:test'
import assert from 'node:assert/strict'
import { rankingSelection, selectedRival } from '../src/lib/rankingSelection.ts'

test('Home comparisons keep both identities out of history and bind selection to this login and distance',()=>{
  const current=new AbortController()
  const viewer='viewer-id', rival='rival-id'
  const state=rankingSelection(current.signal,viewer,60,rival)
  assert.deepEqual(Object.keys(state),['rankingTicket'])
  assert.match(state.rankingTicket,/^[a-f0-9-]{36}$/)
  assert.equal(selectedRival(current.signal,viewer,60,state),rival)
  assert.equal(selectedRival(current.signal,'other',60,state),undefined)
  assert.equal(selectedRival(current.signal,viewer,100,state),undefined)
  assert.equal(selectedRival(new AbortController().signal,viewer,60,state),undefined)
  assert.equal(selectedRival(current.signal,viewer,60,{podium:{viewer,distance:60,rival}}),undefined)
  assert.equal(selectedRival(undefined,viewer,60,state),undefined)
  current.abort()
  assert.equal(selectedRival(current.signal,viewer,60,state),undefined)
  assert.equal(rankingSelection(current.signal,viewer,60,rival),undefined)
})

test('only the latest valid comparison ticket is usable',()=>{
  const {signal}=new AbortController()
  const first=rankingSelection(signal,'viewer',50,'A')
  const latest=rankingSelection(signal,'viewer',50,'B')
  assert.equal(rankingSelection(signal,'viewer',50,'viewer'),undefined)
  assert.equal(selectedRival(signal,'viewer',50,first),undefined)
  assert.equal(selectedRival(signal,'viewer',50,latest),'B')
  assert.equal(selectedRival(signal,'viewer',50,{rankingTicket:'forged'}),undefined)
})
