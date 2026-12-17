import test from 'node:test'
import assert from 'node:assert/strict'
import {pastedEmailCode} from '../src/lib/pastedEmailCode.ts'

test('a full pasted code replaces a draft without losing its last digit or leading zero',()=>{
  for(const gap of ['',' ','-',' ‑ ','\u00a0','\u202f','\u2009','\u200b','‐']){
    assert.equal(pastedEmailCode('  012'+gap+'345\n','34',1,1),'012345')
  }
})

test('partial digits respect the selection and must fit without truncation',()=>{
  assert.equal(pastedEmailCode('456','123',3,3),'123456')
  assert.equal(pastedEmailCode('0','123456',1,2),'103456')
  assert.equal(pastedEmailCode('456','1234',4,4),null)
  assert.equal(pastedEmailCode('1','',null,null),'1')
})

test('mixed text or an incompatible code never silently becomes a valid six-digit code',()=>{
  for(const value of ['','  ','1234567','234 5678','Code 123456','123456?','123:456','-123456','12\n3456','123456/','1'.repeat(90)])
    assert.equal(pastedEmailCode(value,'654321',0,6),null)
})
