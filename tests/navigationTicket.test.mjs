import test from 'node:test'
import assert from 'node:assert/strict'
import { historySelection, selectedRun } from '../src/lib/historySelection.ts'
import { rankingSelection, selectedRival } from '../src/lib/rankingSelection.ts'

function withCrypto(source, run) {
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto')
  Object.defineProperty(globalThis,'crypto',{configurable:true,value:source})
  try { run() } finally { Object.defineProperty(globalThis,'crypto',descriptor) }
}

test('Web Crypto without randomUUID supports history and ranking choices without storing identities',()=>{
  const {signal}=new AbortController()
  let counter=0
  withCrypto({getRandomValues(bytes){
    assert.equal(bytes.byteLength,16)
    return bytes.fill(++counter)
  }},()=>{
    const first=historySelection(signal,'ghost','archived-run')
    assert.deepEqual(first,{historyTicket:'01'.repeat(16)})
    assert.equal(selectedRun(signal,first)?.id,'archived-run')
    const second=rankingSelection(signal,'runner',60,'rival')
    assert.deepEqual(second,{rankingTicket:'02'.repeat(16)})
    assert.equal(selectedRival(signal,'runner',60,second),'rival')
    assert.equal(selectedRival(signal,'runner',50,second),undefined)
    assert.equal(selectedRival(new AbortController().signal,'runner',60,second),undefined)
    assert.equal(selectedRun(signal,second),undefined)
    assert.equal(selectedRival(signal,'runner',60,first),undefined)
  })
  assert.equal(counter,2)
})

test('a missing or failed random source retires previous choices and marks the comparison unavailable',()=>{
  for (const crypto of [undefined,{}, {getRandomValues(){throw Error()}}, {randomUUID(){throw Error()}}]) {
    const {signal}=new AbortController()
    const run=historySelection(signal,'duel','old-run')
    const pick=rankingSelection(signal,'runner',100,'old-rival')
    assert.ok(run && pick)
    withCrypto(crypto,()=>{
      const history=historySelection(signal,'ghost','new-run')
      assert.deepEqual(history,{historyTicket:null})
      assert.equal(selectedRun(signal,history),undefined)
      const unavailable=rankingSelection(signal,'runner',100,'new-rival')
      assert.deepEqual(unavailable,{rankingTicket:null})
      assert.equal(selectedRival(signal,'runner',100,unavailable),undefined)
      assert.equal(selectedRun(signal,run),undefined)
      assert.equal(selectedRival(signal,'runner',100,pick),undefined)
    })
  }
})

test('a blocked crypto getter cannot interrupt either navigation',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto')
  const {signal}=new AbortController()
  try {
    Object.defineProperty(globalThis,'crypto',{configurable:true,get(){throw Error('unavailable')}})
    assert.deepEqual(historySelection(signal,'duel','a'),{historyTicket:null})
    assert.deepEqual(rankingSelection(signal,'b',60,'c'),{rankingTicket:null})
  } finally {
    Object.defineProperty(globalThis,'crypto',descriptor)
  }
})
