import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveDraft, sessionCourses, deleteDraft } from '../src/lib/sessionCourses.ts';
import { createAuthSessionLifetime } from '../src/lib/authSessionLifetime.ts';

const session = n => ({
  user:{id:'runner'},
  access_token:'a.'+Buffer.from(JSON.stringify({sub:'runner',session_id:'00000000-0000-4000-8000-00000000000'+n})).toString('base64url')+'.b'
});

test('memory-only routes survive token refresh and retire on logout or another session for the same runner', () => {
  const lifetime = createAuthSessionLifetime();
  const first = lifetime.update(session(1));
  const points = [[0,10],[0.001,10]];
  const {id} = saveDraft(first,'Park',points);
  points[0][1] = 9;
  const refreshed = lifetime.update({...session(1),access_token:session(1).access_token+'z'});
  assert.equal(sessionCourses(refreshed)[0].points[0][1],10);
  const next = lifetime.update(session(2));
  assert.deepEqual(sessionCourses(first),[]);
  assert.deepEqual(sessionCourses(next),[]);
  assert.throws(()=>saveDraft(first,'Late',[[0,10],[0.001,10]],id),/Sitzung/);
  saveDraft(next,'New',[[0,10],[0.001,10]]);
  lifetime.update(null);
  assert.deepEqual(sessionCourses(next),[]);
});

test('draft versions and deletions do not mutate the source geometry or another session', () => {
  const a = new AbortController().signal;
  const b = new AbortController().signal;
  const points = [[0,10],[0.001,10]];
  const parent = saveDraft(a,'First',points).id;
  const child = saveDraft(a,'Next',[...points,points[0]],parent).id;
  const snapshot = sessionCourses(a);
  assert.equal(snapshot[0].parent,parent);
  snapshot[1].points.pop();
  deleteDraft(b,child);
  assert.equal(sessionCourses(a).length,2);
  deleteDraft(a,child);
  assert.deepEqual(sessionCourses(a)[0].points,points);
  assert.throws(()=>saveDraft(a,'Bad',[[0,0],[0,0]]));
});
