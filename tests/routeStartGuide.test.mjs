import test from 'node:test';
import assert from 'node:assert/strict';
import { bearingToStart, screenHeading, startDirection } from '../src/lib/routeStartGuide.ts';

test('bearings point from the runner to A, including longitude scale and wrap',()=>{
  assert.equal(bearingToStart([5,40],[5,40.001]),0);
  assert.equal(bearingToStart([5,40],[5,39.999]),180);
  assert.equal(bearingToStart([179.999,0],[-179.999,0]),90);
  assert.ok(Math.abs(bearingToStart([10,60],[10.002,60.001])-45)<0.01);
});

test('screen north uses an absolute compass, honours landscape and rejects bad readings',()=>{
  const safari={webkitCompassHeading:330,webkitCompassAccuracy:6,absolute:false,alpha:42};
  assert.equal(screenHeading(safari,0),330);
  assert.equal(screenHeading(safari,90),60);
  assert.equal(screenHeading(safari,-90),240);
  for(const accuracy of [-1,30,NaN]) {
    assert.equal(screenHeading({...safari,webkitCompassAccuracy:accuracy},0),null);
  }
  for(const heading of [undefined,null,NaN,-1,360]) {
    assert.equal(screenHeading({...safari,webkitCompassHeading:heading},0),null);
  }
  assert.equal(screenHeading({...safari,beta:85},0),null);
  assert.equal(screenHeading({absolute:false,alpha:42},0),null);
  assert.equal(screenHeading({absolute:true,alpha:null},0),null);
  assert.equal(screenHeading({absolute:true,alpha:275},0),85);
  assert.equal(screenHeading({type:'deviceorientationabsolute',alpha:90},90),0);
});

test('turn cues take the short way across north and never imply phone alignment without a heading',()=>{
  assert.deepEqual(startDirection(270,null),{angle:270,cue:'A liegt im Westen'});
  assert.deepEqual(startDirection(5,355),{angle:10,cue:'A liegt vor dir'});
  assert.equal(startDirection(270,90).cue,'A liegt hinter dir');
  assert.deepEqual(startDirection(340,20),{angle:320,cue:'Nach links drehen'});
  assert.deepEqual(startDirection(20,340),{angle:40,cue:'Nach rechts drehen'});
});
