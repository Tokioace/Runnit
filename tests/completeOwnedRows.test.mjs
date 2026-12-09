import test from 'node:test';
import assert from 'node:assert/strict';
import { readCompleteOwnedRows } from '../src/db/readCompleteOwnedRows.ts';

const owner='00000000-0000-4000-8000-000000000051';
const foreign='00000000-0000-4000-8000-000000000053';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=(n,stamp='2026-12-09T12:00:00.123456+00:00')=>({duel_id:id(n),user_id:owner,created_at:stamp});
function client(pages){
  const calls=[];
  return {calls,from(table){
    const c={table,filters:[],orders:[]}; calls.push(c);
    const q={select(columns){c.columns=columns;return q;},eq(k,v){c.filters.push([k,v]);return q;},
      or(v){c.or=v;return q;},order(k,v){c.orders.push([k,v]);return q;},
      limit(v){c.limit=v;return q;},abortSignal(signal){c.signal=signal;
        const page=pages.shift();return typeof page==='function'?page(signal):Promise.resolve(page??{data:[],error:null});}};
    return q;
  }};
}
const page=data=>({data,error:null});
const opts=(patch={})=>({pageSize:150,maxRequests:10,signal:new AbortController().signal,...patch});
const read=(c,o=opts())=>readCompleteOwnedRows(c,'duels',owner,'duel_id,user_id,created_at',o);

test('complete owner read preserves microseconds and continues after short REST pages until empty',async()=>{
  const a=row(3),b=row(2),c=row(9,'2026-12-09T12:00:00.123455+00:00');
  const db=client([page([a,b]),page([c]),page([])]);
  assert.deepEqual(await read(db),[a,b,c]);
  assert.equal(db.calls.length,3);
  assert.deepEqual(db.calls[0].filters,[['user_id',owner]]);
  assert.deepEqual(db.calls[0].orders,[['created_at',{ascending:false}],['duel_id',{ascending:false}]]);
  assert.equal(db.calls[1].or,'created_at.lt.'+b.created_at+',and(created_at.eq.'+b.created_at+',duel_id.lt.'+b.duel_id+')');
  assert.equal(db.calls[2].or,'created_at.lt.'+c.created_at+',and(created_at.eq.'+c.created_at+',duel_id.lt.'+c.duel_id+')');
  assert.equal(db.calls[0].limit,150);
});

test('same instant in another offset must still use the UUID tie-breaker',async()=>{
  const a=row(2),b=row(1,'2026-12-09T13:00:00.123456+01:00');
  assert.deepEqual(await read(client([page([a]),page([b]),page([])])),[a,b]);
  await assert.rejects(read(client([page([b]),page([a])])),/cursor/);
});

test('complete reader rejects foreign, duplicate, malformed and non-progressing pages',async()=>{
  for(const pages of [
    [page([{...row(1),user_id:foreign}])],
    [page([row(1),row(1)])],
    [page([row(1)]),page([row(1,'2026-12-09T11:00:00Z')])],
    [page([row(1)]),page([row(2)])],
    [page([row(1),row(2)])],
    [page([row(1,'2026-02-31T12:00:00Z')])],
    [page([row(1,'2026-12-09T12:00:00Z),or(id.gt.x)')])],
    [page([{...row(1),duel_id:'not-uuid'}])],
    [page(null)],
  ]) await assert.rejects(read(client(pages)));
  await assert.rejects(read(client([page([row(2),row(1)])]),opts({pageSize:1})),/page/);
});

test('request budget, backend failure and cancellation never return a partial array',async()=>{
  const budget=client([page([row(1)]),page([])]);
  await assert.rejects(read(budget,opts({maxRequests:1})),/budget exhausted/);
  assert.equal(budget.calls.length,1);
  const error=new Error('backend failure');
  await assert.rejects(read(client([page([row(1)]),{error,data:null}])),/backend failure/);
  const controller=new AbortController();
  const stopped=client([page([row(1)]),()=>{controller.abort();return Promise.resolve(page([]));}]);
  await assert.rejects(read(stopped,opts({signal:controller.signal})),/aborted|Retired/);
  assert.equal(stopped.calls.length,2);
  const stalled=client([()=>new Promise(()=>{})]);
  await assert.rejects(read(stalled,opts({timeoutMs:10})),/deadline|aborted/);
  assert.equal(stalled.calls[0].signal.aborted,true);
  const retired=client([]); controller.abort();
  await assert.rejects(read(retired,opts({signal:controller.signal})),/aborted/);
  assert.equal(retired.calls.length,0);
});

test('Ghost and archive use their existing owner, timestamp and ID contracts',async()=>{
  for(const [source,table,stamp] of [['ghosts','ghost_run_sessions','created_at'],
      ['finishedGhosts','ghost_run_sessions','created_at'],['archive','archived_personal_duel_times','occurred_at']]){
    const a={id:id(2),user_id:owner,[stamp]:'2026-12-09T12:00:00Z',run_state:'finished'};
    const db=client([page([a]),page([])]);
    assert.deepEqual(await readCompleteOwnedRows(db,source,owner,'id,user_id,'+stamp+',run_state',opts()),[a]);
    assert.equal(db.calls[0].table,table);
    assert.deepEqual(db.calls[0].orders,[[stamp,{ascending:false}],['id',{ascending:false}]]);
    assert.deepEqual(db.calls[0].filters,source==='finishedGhosts'?[['user_id',owner],['run_state','finished']]:[['user_id',owner]]);
    assert.ok(db.calls[1].or.startsWith(stamp+'.lt.'));
  }
  await assert.rejects(readCompleteOwnedRows(client([page([{id:id(1),user_id:owner,created_at:row(1).created_at,run_state:'stopped'}])]),'finishedGhosts',owner,'*',opts()),/finished/);
});
