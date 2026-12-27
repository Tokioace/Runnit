import test from 'node:test'
import assert from 'node:assert/strict'
import {routeGhostComparison,routeLiveHint,routeMetres} from '../src/street/courseUnits.ts'

test('GPS loss takes priority over turn uncertainty and the screen reminder returns after recovery',()=>{
  for(const awake of [true,false]){
    assert.match(routeLiveHint(false,true,awake),/Warte auf GPS/)
    assert.match(routeLiveHint(true,true,awake),/Wende unklar.*Zeit läuft weiter/)
    assert.match(routeLiveHint(true,false,awake),/^Display/)
  }
})

test('halfway through a 111 m route the two labels still sum to 111 m',()=>{
  assert.deepEqual(routeMetres(111.195,55.5975),{total:'111 m',done:'56 m',left:'55 m'})
  assert.deepEqual(routeMetres(111,55.5),{total:'111 m',done:'56 m',left:'55 m'})
})

test('raw progress determines arrival and both labels stay consistent across kilometre boundaries',()=>{
  for(const length of [50,111.195,999.7,1000,1234.5,49999.8,50000]){
    let previous=-1
    for(const fraction of [-.01,0,.001,.1,.4,.5,.75,.995,.999999,1,1.05]){
      const {done,left,total}=routeMetres(length,length*fraction)
      assert.equal(total,Math.round(length)+' m')
      assert.equal(parseInt(done)+parseInt(left),Math.round(length))
      assert.equal(left==='0 m',fraction>=1)
      assert.ok(parseInt(done)>=previous && parseInt(done)>=0 && parseInt(left)>=0)
      previous=parseInt(done)
    }
  }
})

test('GPS route comparison names the ghost relative to the runner and preserves the coach sign',()=>{
  const ahead=routeGhostComparison(83.36,50,30)
  assert.equal(ahead.label,'ca. 33 m hinter dir')
  assert.equal(ahead.ghostM,50)
  assert.equal(ahead.gapM,83.36-50)
  const behind=routeGhostComparison(50,83.36,30)
  assert.equal(behind.label,'ca. 33 m vor dir')
  assert.equal(behind.ghostM,83.36)
  assert.equal(behind.gapM,-ahead.gapM)
  assert.equal(routeGhostComparison(0,1234,30).label,'ca. 1,23 km vor dir')
})

test('no cue or ghost marker inside the GPS margin or after ghost arrival',()=>{
  for (const distance of [20,49,50,51,80]) {
    assert.deepEqual(routeGhostComparison(distance,50,30),
      {gapM:null,ghostM:undefined,label:'Abstand unklar'})
  }
  assert.deepEqual(routeGhostComparison(50,undefined,30),{gapM:null,ghostM:undefined,label:'im Ziel'})
})
