import test from 'node:test'
import assert from 'node:assert/strict'
import {routeMetres} from '../src/street/courseUnits.ts'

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
