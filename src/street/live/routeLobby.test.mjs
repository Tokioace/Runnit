import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { lobby, isLobbyTicket, confirmRouteFinish } from '../../../server/routeLobby.mjs';

function fixture(t) {
  t.mock.timers.enable({apis:['Date'],now:1700000000000});
  const db = new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT);
    INSERT INTO users VALUES ('a','Alice'),('b','Bob'),('c','Clara');
    CREATE TABLE sr_blocks(actor TEXT,target TEXT);
    CREATE TABLE routes(id TEXT PRIMARY KEY, public INTEGER);
    INSERT INTO routes VALUES ('course',1),('new-version',1),('private',0);
    CREATE TABLE starts(id TEXT PRIMARY KEY,owner TEXT,route TEXT,created INTEGER);
    CREATE TABLE runs(id TEXT PRIMARY KEY,user_id TEXT,route_id TEXT,ms INTEGER);
  `);
  const call = (user,action,data) => lobby(db,user,'lobby.'+action,data);
  const match=call('a','create',{routeId:'course'});
  const request = (user,action) => call(user,action,{lobby:match.lobby});
  function start() {
    request('b','join');
    request('a','ready');
    const b = request('b','ready'), a = request('a','status');
    return {a,b};
  }
  function finish(user, ticket, ms) {
    db.exec('BEGIN');
    try {
      db.prepare('INSERT INTO runs VALUES(?,?,?,?)').run(ticket,user,'course',ms);
      db.prepare('DELETE FROM starts WHERE id=?').run(ticket);
      const result = confirmRouteFinish(db,user,match.lobby,ticket,ms);
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return {db,call,match,request,start,finish};
}

test('discovery is public-version specific, excludes blocked pairs and protects member actions',t=>{
  const {db,call,request,match} = fixture(t);
  const list = (routeId) => call('b','list',{routeId}).open;
  assert.deepEqual(list('course').map(x=>({...x})),[{lobby:match.lobby,host:'Alice'}]);
  assert.deepEqual(list('new-version'),[]);
  assert.throws(()=>list('private'));
  assert.throws(()=>call(null,'create',{routeId:'course'}));
  assert.throws(()=>call('c','create',{routeId:'private'}));
  assert.throws(()=>request('a','join'));
  assert.throws(()=>request('a','ready'));
  for(const action of ['status','abort','ready']) assert.throws(()=>request('c',action));
  db.exec("INSERT INTO sr_blocks VALUES('b','a')");
  assert.deepEqual(list('course'),[]);
  assert.throws(()=>request('b','join'));
  db.exec('DELETE FROM sr_blocks');
  request('b','join');
  assert.throws(()=>request('c','join'));
  assert.throws(()=>call('b','create',{routeId:'new-version'}));
  assert.equal(request('a','abort').state,'aborted');
  assert.equal(request('b','status').state,'aborted');
});

test('one synchronized server deadline, private tickets, no classification before both validated rows',t=>{
  const {db,start,request,match,finish}=fixture(t);
  const {a,b}=start();
  assert.equal(a.state,'countdown');
  assert.equal(a.epoch,Date.now()+10000);
  assert.equal(a.epoch,b.epoch);
  assert.notEqual(a.ticket,b.ticket);
  assert.equal(JSON.stringify(a).includes(b.ticket),false);
  assert.equal(isLobbyTicket(db,b.ticket),true);
  assert.equal(isLobbyTicket(db,'solo'),false);
  assert.equal(request('b','ready').ticket,b.ticket);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM starts').get().n,2);
  assert.throws(()=>finish('a',a.ticket,8000));
  t.mock.timers.tick(18000);
  assert.throws(()=>finish('a',b.ticket,8000));
  assert.throws(()=>confirmRouteFinish(db,'a',match.lobby,a.ticket,8000));
  assert.equal(finish('a',a.ticket,8000).state,'running');
  assert.equal(request('b','status').opponentMs,undefined);
  assert.throws(()=>confirmRouteFinish(db,'a',match.lobby,a.ticket,8000));
  // The first finisher may leave while the runner still on course stays live.
  t.mock.timers.tick(19000);request('b','status');
  t.mock.timers.tick(19000);request('b','status');
  const completed=finish('b',b.ticket,46000);
  assert.equal(completed.state,'completed');
  assert.equal(completed.opponentMs,8000);
  assert.equal(request('a','status').opponentMs,46000);
  assert.equal(request('a','abort').state,'completed');
});

for(const reason of ['abort','disconnect','block']) test(reason+' prevents late route results and revokes start tickets',t=>{
  const {db,start,request,finish}=fixture(t);
  const {a}=start();
  if(reason==='abort') request('a','abort');
  if(reason==='block') db.exec("INSERT INTO sr_blocks VALUES('a','b')");
  t.mock.timers.tick(reason==='disconnect' ? 31000 : 18000);
  assert.equal(request('b','status').state,'aborted');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM starts').get().n,0);
  assert.throws(()=>finish('a',a.ticket,8000));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM runs').get().n,0);
});
