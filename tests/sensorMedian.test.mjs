import test from 'node:test';
import assert from 'node:assert/strict';
import {sensorMedian} from '../src/lib/sensorMedian.ts';
import {assessFairPlay} from '../src/lib/fairPlay.ts';
import {analyzeSprintCadence,syntheticSprintTrace} from '../src/lib/sprintCadence.ts';
test('median handles empty, odd, even and unsorted inputs without mutation',()=>{
 assert.equal(sensorMedian([]),null);
 assert.equal(sensorMedian([7]),7);
 const values=[9,1,3,5];
 assert.equal(sensorMedian(values),4);
 assert.deepEqual(values,[9,1,3,5]);
 assert.equal(sensorMedian([9,1,3]),3);
 assert.equal(assessFairPlay([],[]).gpsAccuracyMedianM,null);
 assert.equal(analyzeSprintCadence([]).status,'insufficient-evidence');
 assert.equal(analyzeSprintCadence(syntheticSprintTrace('running-225')).status,'sprint-like-rhythm');
});
