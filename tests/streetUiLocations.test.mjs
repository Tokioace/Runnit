import test from 'node:test';
import assert from 'node:assert/strict';
import { SPRINT_DISTANCES as distances } from '../src/lib/sprintDistance.ts';
import { locationQuery, readTracks, sprintFinish } from '../src/street/ui/sprintLocations.ts';
import { meters } from '../src/street/geometry.ts';

const center = [0,0];
const a = {lat:0,lon:0}, b = {lat:.0008,lon:.0008};
const track = {
  type:'way', id:1, tags:{ leisure:'track', sport:'running', surface:'tartan', access:'yes' },
  geometry:[a,b],
};
const parse = (...elements) => readTracks({elements},center);

test('nearby discovery sends only a rounded search center, rejects invalid coordinates', () => {
  const query = locationQuery([.01783,.12344]);
  assert.match(query,/around:3500,0\.12,0\.02/);
  assert.doesNotMatch(query,/01783|12344/);
  assert.throws(() => locationQuery([NaN,0]));
});

test('one mapped straight includes runout and yields precise private route lengths for all sprint distances', () => {
  assert.deepEqual(distances,[50,60,100]);
  const [candidate] = parse(track);
  for (const distance of distances) {
    const result = meters(candidate.start,sprintFinish(candidate,distance));
    assert.ok(result >= distance && result < distance+.002);
  }
  const [short] = parse({...track,geometry:[a,{lat:.0008,lon:0}]});
  assert.throws(() => sprintFinish(short,100));
});

test('exclude unsuitable access, unknown surfaces, steep inclines, short and bent segments', () => {
  for (const tags of [
    {access:undefined}, {access:'private'}, {foot:'no'}, {sport:'cycling'},
    {surface:undefined}, {surface:'dirt'}, {incline:'8%'}, {'access:conditional':'no @ weekdays'},
  ]) assert.deepEqual(parse({...track,tags:{...track.tags,...tags}}),[]);
  assert.deepEqual(parse({...track,geometry:[a,{lat:.0005,lon:0},{lat:.0005,lon:.0005}]}),[]);
});

test('crossing roads without a shared node and isolated barriers block suggestions', () => {
  const road = { type:'way',id:2,tags:{highway:'service'},geometry:[{lat:0,lon:.0008},{lat:.0008,lon:0}] };
  assert.deepEqual(parse(track,road),[]);
  assert.deepEqual(parse(track,{type:'node',id:3,tags:{barrier:'gate'},...a}),[]);
});

test('incomplete hazard data and partial Overpass failures fail closed', () => {
  assert.throws(() => parse(track,{type:'way',id:2,tags:{highway:'service'}}));
  assert.throws(() => readTracks({remark:'timeout',elements:[track]},center));
});
