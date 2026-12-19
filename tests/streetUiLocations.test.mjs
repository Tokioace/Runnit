import test from 'node:test';
import assert from 'node:assert/strict';
import { SPRINT_DISTANCES as distances } from '../src/lib/sprintDistance.ts';
import { hasSprintRunout, locationQuery, readTracks, sprintFinish } from '../src/street/ui/sprintLocations.ts';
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

test('track length is never a sprint choice, and old inputs cannot draw a finish', () => {
  const [lane] = parse(track);
  for (const distance of [50,60,100]) {
    assert.equal(hasSprintRunout(distance+20,distance),true);
    assert.equal(hasSprintRunout(distance+19.99,distance),false);
  }
  for (const retired of [70,75,80,120,'60',null]) {
    assert.equal(hasSprintRunout(lane.length,retired),false);
    assert.throws(() => sprintFinish(lane,retired));
  }
  for (const length of [Infinity, NaN, 501, lane.length+1]) {
    assert.throws(() => sprintFinish({...lane,length},60));
  }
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

test('account draft preserves the sprint only, is session-bound and drops its runout',async()=>{
  const {saveTrackDraft}=await import('../src/lib/trackDraft.ts');
  const {sessionCourses}=await import('../src/lib/sessionCourses.ts');
  const session=new AbortController();
  const [lane]=parse(track);
  for (const distance of distances) {
    const {id}=saveTrackDraft(session.signal,{...lane,name:'Oval\u202e'+ '🚀'.repeat(45)},distance);
    assert.match(id,/^local-[0-9a-f-]{36}$/);
    const [draft]=sessionCourses(session.signal);
    assert.deepEqual(draft.points,[lane.start,sprintFinish(lane,distance)]);
    assert.notDeepEqual(draft.points[1],lane.end);
    assert.ok(draft.name.length<=64 && draft.name.isWellFormed() && !draft.name.includes('\u202e'));
    assert.ok(draft.meters>=distance && draft.meters<distance+.002);
  }
  assert.throws(()=>saveTrackDraft(session.signal,lane,75));
  assert.throws(()=>saveTrackDraft(session.signal,{...lane,length:Infinity},60));
  assert.throws(()=>saveTrackDraft(session.signal,{...lane,end:lane.start},60));
  const [short]=parse({...track,geometry:[a,{lat:.0008,lon:0}]});
  assert.throws(()=>saveTrackDraft(session.signal,short,100));
  assert.equal(sessionCourses(session.signal).length,3);
  assert.deepEqual(sessionCourses(new AbortController().signal),[]);
  session.abort();
  assert.deepEqual(sessionCourses(session.signal),[]);
  assert.throws(()=>saveTrackDraft(session.signal,lane,60));
});
