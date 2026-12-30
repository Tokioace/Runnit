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

test('a rival picked on one city board is not carried into the world, country or another city',()=>{
  const {signal}=new AbortController()
  const berlin='{"p_scope":"city","p_country":"DE","p_city":"osm:R:62422"}'
  const state=rankingSelection(signal,'runner',60,'neighbour',berlin)
  assert.deepEqual(Object.keys(state),['rankingTicket'])
  assert.equal(selectedRival(signal,'runner',60,state,berlin),'neighbour')
  for(const scope of [undefined,'global',berlin.replace('62422','12345'),'{"p_scope":"country","p_country":"DE","p_city":null}'])
    assert.equal(selectedRival(signal,'runner',60,state,scope),undefined)
})

test('the ranking menu keeps four unique choices in memory, separate from profile and other visits',async()=>{
  const {rememberArea}=await import('../src/lib/rankingVisit.ts')
  const visit={recent:[]},another={recent:[]}
  const cities=['Berlin','Hamburg','Bremen','Dresden','Hannover'].map((cityName,i)=>({
    scope:'city',place:{countryCode:'DE',countryName:'Deutschland',cityName,cityId:'osm:R:'+(i+1)},
  }))
  for(const area of cities)rememberArea(visit,area)
  assert.deepEqual(visit.recent,cities.slice(1).reverse())
  rememberArea(visit,cities[1])
  rememberArea(visit,{scope:'country',place:cities[1].place})
  rememberArea(visit,{scope:'country',place:cities[3].place})
  rememberArea(visit,{scope:'global',place:cities[3].place})
  assert.equal(visit.area.scope,'global')
  assert.equal(visit.area.place.cityName,'Dresden')
  assert.deepEqual(visit.recent.map(item=>item.scope),['country','city','city','city'])
  assert.equal(visit.recent[1].place.cityName,'Hamburg')
  assert.deepEqual(another,{recent:[]})
})
