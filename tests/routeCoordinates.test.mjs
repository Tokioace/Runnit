import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRouteCoordinates, lengthOf } from '../src/street/geometry.ts'
import { routeIssue } from '../src/street/footRoute.ts'

test('German decimal commas require a semicolon and preserve latitude-first entry',()=>{
  assert.deepEqual(parseRouteCoordinates('52,5200; 13,4050'),[13.405,52.52])
  assert.deepEqual(parseRouteCoordinates('  -33,865 ; +151,209  '),[151.209,-33.865])
  assert.deepEqual(parseRouteCoordinates('+1,25;-0.125'),[-0.125,1.25])
  assert.deepEqual(parseRouteCoordinates('52,13'),[13,52])
})

test('existing decimal points, signs and delimiters still work at the map bounds',()=>{
  for(const entry of ['+.5, -.25','+.5 ; -.25','  +.5   -.25  ','+.5\t-.25']){
    assert.deepEqual(parseRouteCoordinates(entry),[-.25,.5])
  }
  assert.deepEqual(parseRouteCoordinates('85,180'),[180,85])
  assert.deepEqual(parseRouteCoordinates('-85 -180'),[-180,-85])
  assert.deepEqual(parseRouteCoordinates('0;0'),[0,0])
})

test('malformed pairs and out-of-range coordinates cannot add a waypoint',()=>{
  for(const entry of [
    '', ' ', '13', '12;', ',13', ';13', '1,,2', '1;;2', '1, ;2', '1;,2', '1; 2;',
    '1 2 3', '1; 2 3', '52,52,13,4', '52,52 13,4', '52.52,13,4', '1.2,3;4', '1-2',
    '1.;2', '++1;2', '1;--2', '0x10 4', '1e1;0', '0 1e-3', 'NaN,0', '0;Infinity',
    '85,001;0', '-85.1 0', '0;180,001', '0, -181',
  ])assert.equal(parseRouteCoordinates(entry),null,entry)
})

test('a manual route retains its actual length without a routing provider',()=>{
  const points=['10,000; 0','10,002; 0','10,002; 0,002'].map(parseRouteCoordinates)
  assert.deepEqual(points,[[0,10],[0,10.002],[.002,10.002]])
  assert.equal(routeIssue(points),'')
  assert.equal(Math.round(lengthOf(points)),441)
})
