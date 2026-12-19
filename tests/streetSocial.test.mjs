import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { leaders, social } from '../server/social.mjs';

function fixture(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT);
    CREATE TABLE matches(id TEXT PRIMARY KEY,payload TEXT);
    CREATE TABLE routes(id TEXT PRIMARY KEY,owner TEXT,name TEXT,public INTEGER,meters REAL);
    CREATE TABLE runs(id TEXT PRIMARY KEY,user_id TEXT,route_id TEXT,duel_id TEXT,distance REAL,ms INTEGER,
      speed REAL,accel REAL,mode TEXT,created INTEGER,eligible INTEGER,points TEXT);
    INSERT INTO users VALUES('a','Athena'),('b','Boreas'),('c','Ceto');
    INSERT INTO routes VALUES('secret','a','Private route',0,180),('open','b','Public route',1,220);
  `);
  const now=Date.now();
  const request=(userId,name,data={})=>social({db,userId,action:'social.'+name,data});
  const settings=(id,change={})=>request(id,'settings',{accepts:true,listed:true,notices:true,city:'Berlin',country:'DE',...change});
  const run=({id,user,created=now-10000,ms=8500,distance=60,route=null,duel=null,eligible=1,mode='duel',points=[{ms:0,m:0},{ms,m:distance}]})=>
    db.prepare('INSERT INTO runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id,user,route,duel,distance,ms,9.3,1.8,mode,created,eligible,JSON.stringify(points));
  return {db,now,request,settings,run};
}

test('direct chat approval, membership, retry, unread, audio and blocking use the server identity',async t=>{
  const {request}=fixture(t);
  const {id:room}=await request('a','create',{peer:'b'});
  const text={room,nonce:'one',kind:'text',text:'Sprint later?',author:'b'};
  assert.equal((await request('b','inbox')).invites[0].inviter,'Athena');
  await assert.rejects(request('a','send',text),/ausstehend/);
  await assert.rejects(request('b','thread',{room}),/Einladung/);
  await assert.rejects(request('c','accept',{room}),/Kein Zugriff/);
  await request('b','accept',{room});
  assert.equal((await request('b','create',{peer:'a'})).id,room);
  const {id:post}=await request('a','send',text);
  const receipt={room,nonce:text.nonce};
  assert.equal((await request('a','receipt',receipt)).id,post);
  assert.equal(await request('b','receipt',receipt),null);
  await assert.rejects(request('c','receipt',receipt));
  const other=await request('a','create',{title:'Other'});
  assert.equal(await request('a','receipt',{...receipt,room:other.id}),null);
  await request('a','leave',{room:other.id});
  assert.equal((await request('a','send',text)).id,post);
  assert.equal((await request('b','inbox')).rooms[0].unread,1);
  const thread=await request('b','thread',{room});
  assert.equal(thread.posts.length,1);
  assert.equal(thread.posts[0].author,'a');
  await request('b','seen',{room,post});
  assert.equal((await request('b','inbox')).rooms[0].unread,0);
  const voice='data:audio/webm;base64,GkXfow==';
  await assert.rejects(request('a','send',{room,nonce:'audio',kind:'voice',voice:'data:text/html;base64,ZW1wdHk='}),/Audioformat/);
  const audio=await request('a','send',{room,nonce:'audio',kind:'voice',voice});
  await assert.rejects(request('c','voice',{room,post:audio.id}),/Kein Zugriff/);
  assert.equal((await request('b','voice',{room,post:audio.id})).voice,voice);
  await request('b','report',{room,post,reason:'Test report'});
  await request('b','block',{id:'a'});
  await assert.rejects(request('a','thread',{room}),/Kein Zugriff/);
  await assert.rejects(request('a','create',{peer:'b'}),/Einladung/);
  assert.equal((await request('a','inbox')).rooms.length,0);
  await request('b','unblock',{id:'a'});
  assert.notEqual((await request('a','create',{peer:'b'})).id,room);
});

test('crew events, participation, cancellation and public share cards require proper permissions',async t=>{
  const {request,settings,now,run}=fixture(t);
  await settings('b',{accepts:false});
  const {id:room}=await request('a','create',{title:'Sprint Crew'});
  await assert.rejects(request('a','invite',{room,id:'b'}),/Einladung/);
  await settings('b');
  await request('a','send',{room,nonce:'prior',kind:'text',text:'Crew history is visible after joining'});
  await request('a','invite',{room,id:'b'});
  assert.equal((await request('b','inbox')).invites[0].unread,0);
  await request('b','accept',{room});
  assert.equal((await request('b','inbox')).rooms[0].unread,1);
  await assert.rejects(request('b','invite',{room,id:'c'}));
  await assert.rejects(request('a','send',{room,nonce:'secret',kind:'route',route:'secret'}),/öffentliche/);
  const route=await request('a','send',{room,nonce:'open',kind:'route',route:'open'});
  run({id:'mine',user:'a',mode:'solo',eligible:0});
  run({id:'incomplete',user:'a',mode:'ghost',eligible:0,points:[]});
  await assert.rejects(request('a','send',{room,nonce:'incomplete',kind:'result',run:'incomplete'}));
  await assert.rejects(request('b','send',{room,nonce:'personal',kind:'result',run:'mine'}));
  const personal=await request('a','send',{room,nonce:'personal',kind:'result',run:'mine'});
  const {id:post}=await request('a','send',{room,nonce:'plan',kind:'plan',distance:60,mode:'ghost',times:[now+120000,now+60000]});
  const thread=await request('b','thread',{room});
  assert.equal(thread.posts.find(p=>p.id===route.id).route.name,'Public route');
  assert.equal(thread.posts.find(p=>p.id===personal.id).body.result.eligible,0);
  assert.deepEqual(thread.posts.find(p=>p.id===post).body.times,[now+60000,now+120000]);
  assert.equal((await request('b','inbox')).events[0].mode,'ghost');
  assert.equal((await request('b','inbox')).events[0].voted,false);
  await request('b','vote',{room,post,choice:1});
  assert.equal((await request('b','inbox')).next.time,now+120000);
  await request('b','mute',{room,muted:true});
  assert.equal((await request('b','inbox')).next,undefined);
  await request('b','vote',{room,post,choice:-1});
  assert.equal((await request('b','inbox')).events.length,0);
  await assert.rejects(request('b','cancel',{room,post}));
  assert.ok((await request('a','thread',{room})).posts.every(p=>!p.revokedNonce));
  await request('a','cancel',{room,post});
  assert.equal((await request('a','thread',{room})).posts.find(p=>p.id===post).revokedNonce,'plan');
  assert.ok((await request('b','thread',{room})).posts.every(p=>!p.revokedNonce));
  await assert.rejects(request('b','vote',{room,post,choice:0}));
  await request('a','kick',{room,id:'b'});
  await assert.rejects(request('b','thread',{room}),/Kein Zugriff/);
  await request('a','invite',{room,id:'b'});
  await request('b','accept',{room});
  assert.deepEqual((await request('b','thread',{room})).posts.find(p=>p.id===post).votes,[]);
});

test('profile remains private by default, keeps personal runs and derives one award per condition',async t=>{
  const {request,settings,run}=fixture(t);
  run({id:'private',user:'a',route:'secret',mode:'route',distance:180,eligible:0});
  run({id:'first',user:'a',mode:'solo',eligible:0,ms:9600,created:Date.now()-40000});
  run({id:'best',user:'a',mode:'solo',eligible:0,ms:8400});
  run({id:'incomplete',user:'a',mode:'ghost',eligible:0,ms:8100,points:[]});
  run({id:'legacy',user:'a',mode:'solo',eligible:0,distance:75,ms:9850});
  run({id:'duel-a',user:'a',duel:'pair',ms:8570});
  run({id:'duel-b',user:'b',duel:'pair',ms:8630});
  assert.deepEqual(await request('b','profile',{id:'a'}),{id:'a',name:'Athena',private:true});
  const own=await request('a','profile',{distance:60});
  assert.equal(own.records[60],8400);
  assert.equal(own.records[75],undefined);
  assert.ok(!own.recent.some(row=>row.id==='legacy'));
  assert.equal(own.form.length,3);
  assert.equal(own.dna.endurance,180);
  assert.equal(own.medals.find(m=>m.id==='record').earned,true);
  assert.equal(own.comparison.current.speed,9.3);
  assert.equal(own.comparison.current.consistency,null);
  assert.equal(own.comparison.current.reaction,null);
  assert.equal(own.comparison.baseline.speed,null);
  assert.equal((await request('a','profile',{distance:60})).xp,own.xp);
  await settings('a');
  const other=await request('b','profile',{id:'a'});
  assert.equal(other.records[60],8570);
  assert.equal(other.dna.endurance,null);
  assert.deepEqual(other.h2h,{wins:1,losses:0,n:1});
  assert.deepEqual(other.recent.map(r=>r.id),['duel-a']);
});

test('a rival DNA comparison uses only the signed-in viewer and current eligible evidence',async t=>{
  t.mock.timers.enable({apis:['Date'],now:1700000000000});
  const {db,request,settings,run,now}=fixture(t);
  const args={id:'b',compare:true,viewer:'c',userId:'c'};
  assert.deepEqual(await request('a','profile',args),{id:'b',name:'Boreas',private:true});
  await settings('b');
  run({id:'target',user:'b',mode:'solo',distance:60,ms:9600});
  const original=await request('a','profile',{id:'b'});
  assert.ok(!('viewer' in original.comparison));
  assert.deepEqual(await request('a','profile',{...args,compare:'true'}),original);
  assert.ok(!('viewer' in (await request('b','profile',args)).comparison));
  const empty={speed:null,acceleration:null,reaction:null,consistency:null,endurance:null,competition:null};
  assert.deepEqual((await request('a','profile',args)).comparison.viewer,empty);
  for(const [i,ms] of [8000,8200,8400,12000].entries()){
    const distance=i===3?100:60,duel='match'+i;
    run({id:'viewer'+i,user:'a',duel,distance,ms});
    run({id:'peer'+i,user:'c',duel,distance,ms:i<2?ms+100:ms-100});
  }
  db.exec("UPDATE runs SET speed=8.6,accel=1.5 WHERE id IN ('viewer0','viewer1','viewer2')");
  run({id:'unpaired',user:'a',duel:'orphan'});
  run({id:'old',user:'a',mode:'solo',created:now-28*86400000});
  run({id:'later',user:'a',mode:'solo',created:now+1});
  run({id:'training',user:'a',mode:'ghost',eligible:0});
  run({id:'no-trace',user:'a',mode:'solo',points:[]});
  run({id:'public',user:'a',route:'open',mode:'route',distance:220});
  run({id:'private',user:'a',route:'secret',mode:'route',distance:900});
  run({id:'unshared',user:'a',route:'open',mode:'route',distance:800,eligible:0});
  run({id:'broken',user:'a',route:'open',mode:'route',distance:700,points:[]});
  const result=await request('a','profile',args);
  assert.deepEqual(result.comparison.viewer,{speed:8.6,acceleration:1.5,reaction:null,
    consistency:Math.sqrt(80000/3),endurance:220,competition:0.5});
  delete result.comparison.viewer;
  assert.deepEqual(result,original);
  db.exec("UPDATE routes SET public=0 WHERE id='open'");
  const otherDistance=await request('a','profile',{...args,distance:100});
  assert.deepEqual(otherDistance.comparison.viewer,{...empty,speed:9.3,acceleration:1.8,competition:0.5});
  for(const [actor,target] of [['a','b'],['b','a']]){
    db.prepare('INSERT INTO sr_blocks VALUES(?,?)').run(actor,target);
    await assert.rejects(request('a','profile',args),/Profil nicht verfügbar/);
    db.exec('DELETE FROM sr_blocks');
  }
});

test('switching rival profiles swaps the same evidenced radar values without rewriting individual records',async t=>{
  const {request,settings,run,db}=fixture(t);
  for(const user of ['a','b']){
    await settings(user);
    run({id:user+'-race',duel:'pair',user,ms:user==='a'?8000:8100});
    run({id:user+'-solo',mode:'solo',user,points:[],ms:7400});
    run({id:user+'-ghost',mode:'ghost',user,points:[{ms:0,m:0}],ms:7500});
    run({id:user+'-route',mode:'route',route:'open',user,points:[],distance:900});
  }
  run({id:'complete',mode:'route',route:'open',user:'b',distance:220});
  db.exec("UPDATE runs SET speed=8.5,accel=1.2 WHERE id='a-race'; UPDATE runs SET speed=8.9,accel=1.4 WHERE id='b-race'");
  const original=await request('a','profile',{id:'b'});
  const ab=await request('a','profile',{id:'b',compare:true});
  const ba=await request('b','profile',{id:'a',compare:true});
  assert.deepEqual(ab.comparison.current,ba.comparison.viewer);
  assert.deepEqual(ab.comparison.viewer,ba.comparison.current);
  assert.deepEqual(ab.comparison.current,{speed:8.9,acceleration:1.4,reaction:null,consistency:null,endurance:220,competition:0});
  assert.deepEqual(ab.comparison.viewer,{speed:8.5,acceleration:1.2,reaction:null,consistency:null,endurance:null,competition:1});
  assert.deepEqual(ab.comparison.baseline,original.comparison.baseline);
  assert.deepEqual({...ab,comparison:original.comparison},original);
  assert.equal(original.records[60],7400);
  assert.deepEqual(await request('a','profile',{id:'b'}),original);
});

test('rankings use selected distance and eligibility, opt-in city and crew, and dismiss real overtakes',async t=>{
  const {db,request,settings,run,now}=fixture(t);
  await settings('a');
  await settings('b');
  await settings('c',{city:'München'});
  run({id:'previous',user:'a',ms:9050,created:now-60000});
  run({id:'record',user:'b',ms:8250,created:now-5000});
  run({id:'one-hundred',distance:100,user:'a',ms:11500});
  run({id:'personal-fast',user:'c',mode:'solo',eligible:0,ms:7950});
  const {id:room}=await request('a','create',{title:'A Crew'});
  await request('a','invite',{room,id:'b'});
  await request('b','accept',{room});
  const args={distance:60,scope:'global',season:false};
  assert.deepEqual((await request('c','board',args)).teams,[]);
  await assert.rejects(request('b','team-listing',{room,listed:true}));
  await request('a','team-listing',{room,listed:true});
  const board=await request('c','board',args);
  assert.deepEqual(board.scores.map(s=>s.id),['b','a']);
  assert.equal(board.teams[0].ms,8650);
  assert.equal(board.cities[0].label,'Berlin, DE');
  assert.equal((await request('a','board',{...args,scope:'city'})).similar.id,'b');
  assert.deepEqual(leaders(db).map(r=>r.user_id),['a']);
  const inbox=await request('a','inbox');
  assert.deepEqual(inbox.notices.map(n=>n.id),['record']);
  await request('a','dismiss',{run:'record'});
  assert.deepEqual((await request('a','inbox')).notices,[]);
  await settings('b',{listed:false});
  assert.deepEqual((await request('a','board',args)).scores.map(s=>s.id),['a']);
});

test('board reports only viewer consent and breaks equal rival gaps in score order',async t=>{
  const {request,settings,run}=fixture(t);
  const board=()=>request('b','board',{distance:60,id:'a',listed:true});
  await settings('a');
  assert.equal((await board()).listed,false);
  await settings('b');
  assert.equal((await board()).listed,true);
  run({id:'mine',user:'b',ms:8500});
  assert.equal((await board()).similar,undefined);
  await settings('c');
  run({id:'slower',user:'a',ms:8600});
  run({id:'faster',user:'c',ms:8400});
  assert.equal((await board()).similar.id,'c');
  run({id:'equal',user:'a',ms:8400});
  const tied=await board();
  assert.equal(tied.similar.id,'a');
  assert.deepEqual(tied.scores.map(s=>s.rank),[1,1,3]);
  await settings('b',{listed:false});
  const privateBoard=await board();
  assert.equal(privateBoard.listed,false);
  assert.equal(privateBoard.mine,undefined);
  assert.equal(privateBoard.similar,null);
  assert.deepEqual(privateBoard.scores.map(s=>s.id),['a','c']);
});

test('private sprint ghost requires an explicit challenge, accepted members, matching owner and live authorization',async t=>{
  const {request,run}=fixture(t)
  const {id:room}=await request('a','create',{peer:'b'})
  await request('b','accept',{room})
  run({id:'sprint',user:'a',mode:'solo',eligible:0,distance:60,ms:9000,points:[0,1,2,3,4,5].map(i=>({ms:i*1800,m:i*12,latitude:42}))})
  const data={room,nonce:'record',kind:'challenge',run:'sprint'}
  await assert.rejects(request('b','send',data))
  const {id:post}=await request('a','send',data)
  const ticket={room,post}
  await assert.rejects(request('c','challenge',ticket))
  const ghost=await request('b','challenge',ticket)
  assert.equal(ghost.name,'Athena')
  assert.equal(ghost.points[5].ms,9000)
  assert.deepEqual(Object.keys(ghost.points[0]),['ms','m'])
  await assert.rejects(request('b','cancel',ticket))
  await request('a','cancel',ticket)
  assert.equal(await request('a','receipt',{room,nonce:data.nonce}),null)
  await assert.rejects(request('b','challenge',ticket))
})

test('home distances isolate public standings, own speed samples, routes and the 75 m archive',async t=>{
  const {db,run,request,settings,now}=fixture(t);
  await settings('a');
  await settings('b');
  run({id:'s50',user:'a',mode:'solo',distance:50,ms:7000,eligible:0});
  run({id:'s60',user:'a',mode:'solo',distance:60,ms:8120,eligible:0});
  run({id:'s75',user:'a',mode:'solo',distance:75,ms:10000,eligible:0});
  run({id:'trail',user:'a',route:'open',mode:'route',distance:100,ms:13000});
  run({id:'public',user:'b',distance:50,ms:7140});
  run({id:'future',user:'a',distance:50,ms:6400,created:now+86400000});
  db.exec("UPDATE runs SET speed=8.1 WHERE id='s50'");
  assert.deepEqual(leaders(db,50).map(r=>r.user_id),['b']);
  assert.deepEqual(leaders(db,60),[]);
  assert.throws(()=>leaders(db,75));
  assert.deepEqual((await request('a','profile')).speeds,{50:8.1,60:9.3,100:null});
  assert.equal((await request('b','profile',{id:'a'})).speeds,undefined);
  await request('b','block',{id:'a'});
  assert.deepEqual(leaders(db,50,'a'),[]);
});

test('one profile uses bounded queries for long duel histories and keeps the most recent streak',async t=>{
  const {db,run,request,settings,now}=fixture(t);
  await settings('a');
  for(let i=0;i<96;i++){
    const duel='pair'+i,created=now-100000+i*1000;
    run({id:'a'+i,user:'a',duel,ms:8000,created});
    run({id:'b'+i,user:'b',duel,ms:i===92?7900:8200,created});
  }
  const prepare=db.prepare.bind(db);
  let queries=0;
  db.prepare=(sql)=>{queries++;return prepare(sql)};
  const p=await request('a','profile');
  assert.equal(p.dna.duels,96);
  assert.equal(p.dna.wins,95);
  assert.equal(p.dna.streak,3);
  assert.ok(queries<12,'96 duels required '+queries+' prepared queries');
  queries=0;
  const rival=await request('b','profile',{id:'a'});
  const basic=queries;
  queries=0;
  const compared=await request('b','profile',{id:'a',compare:true});
  assert.equal(queries,basic+1,'both profiles must use the same batched pair lookup');
  assert.equal(compared.comparison.viewer.competition,1/96);
  assert.deepEqual(compared.comparison.current,rival.comparison.current);
});


test('a blocked former crew member contributes no plans, unread posts or last activity in either direction',async t=>{
  for(const [actor,target] of [['a','b'],['b','a']]) {
    const {db,request,now}=fixture(t);
    const {id:room}=await request('a','create',{title:'Sprint Crew'});
    for(const id of ['b','c']) {
      await request('a','invite',{room,id});
      await request(id,'accept',{room});
    }
    const send=(who,time)=>request(who,'send',{room,nonce:who,kind:'plan',distance:60,times:[time]});
    const {id:kept}=await send('c',now+120000);
    const {id:hidden}=await send('b',now+60000);
    db.prepare('UPDATE sr_posts SET at=? WHERE id=?').run(now-10,kept);
    await request('a','vote',{room,post:hidden,choice:0});
    const initial=await request('a','inbox');
    assert.equal(initial.next.id,hidden);
    assert.equal(initial.rooms[0].unread,2);
    await request(actor,'block',{id:target});
    const inbox=await request('a','inbox');
    assert.deepEqual(inbox.events.map(p=>p.id),[kept]);
    assert.equal(inbox.next,undefined);
    assert.equal(inbox.rooms[0].unread,1);
    assert.equal(inbox.rooms[0].activity,now-10);
    assert.deepEqual((await request('a','thread',{room})).posts.map(p=>p.id),[kept]);
    assert.equal((await request('b','inbox')).rooms.length,0);
    assert.equal((await request('c','inbox')).events.length,2);
  }
});

test('crew history batches one page of plans, retaining scoped votes and only current public routes',async t=>{
  const {db,request,now}=fixture(t)
  const {id:room}=await request('a','create',{title:'Sprint Crew'})
  await request('a','invite',{room,id:'b'})
  await request('b','accept',{room})
  await request('a','invite',{room,id:'c'}) // pending
  const post=db.prepare("INSERT INTO sr_posts(room,author,at,kind,body,nonce) VALUES(?,?,?,'plan',?,?)")
  const vote=db.prepare("INSERT INTO sr_votes VALUES(?,?,?)")
  for(let i=1;i<=53;i++){
    post.run(room,'a',now+i,JSON.stringify({route:i%2?'open':'secret',times:[now+10000]}),'post'+i)
    for(const user of ['a','b','c'])vote.run(i,user,user==='b'?-1:0)
  }
  const prepare=db.prepare.bind(db)
  let queries=0
  db.prepare=sql=>{queries++;return prepare(sql)}
  const {posts}=await request('a','thread',{room})
  const cost=queries
  assert.equal(posts.length,50)
  assert.equal(posts[0].id,4)
  for(const p of posts){
    assert.equal(p.route?.name??null,p.id%2?'Public route':null)
    assert.deepEqual(p.votes.map(v=>[v.id,v.choice]).sort(),[['a',0],['b',-1]])
    assert.ok(p.votes.every(v=>!('post' in v)))
  }
  db.exec("UPDATE routes SET public=0; INSERT INTO sr_blocks VALUES('b','a')")
  const older=await request('a','thread',{room,before:4})
  assert.deepEqual(older.posts.map(p=>p.id),[1,2,3])
  assert.ok(older.posts.every(p=>p.route===null&&p.votes.length===1&&p.votes[0].id==='a'))
  t.diagnostic('50 plans required '+cost+' prepared statements')
  assert.ok(cost<=9,'50 plans required '+cost+' prepared statements')
})

test('share preview skips private courses and invalid ghosts beyond profile and history windows',async t=>{
  const {request,run,db,now}=fixture(t)
  const {id:room}=await request('a','create',{peer:'b'})
  const read=(kind,who='a')=>request(who,'share-preview',{room,kind,id:'a'})
  await assert.rejects(read('result'))
  await assert.rejects(read('result','b'))
  await request('b','accept',{room})
  await assert.rejects(read('result','c'))
  await assert.rejects(read('profile'))
  const points=Array.from({length:6},(_,i)=>({ms:i*1700,m:i*12,latitude:42}))
  run({id:'sprint',user:'a',mode:'solo',eligible:0,points,created:now-6000})
  run({id:'empty',user:'a',mode:'ghost',eligible:0,points:[null,null,null],created:now-5300})
  run({id:'bad',user:'a',mode:'ghost',eligible:0,points:[{ms:0,m:0},{ms:10,m:6},{ms:8500,m:60}],created:now-5000})
  run({id:'route',user:'a',mode:'route',distance:220,route:'open',created:now-4000})
  for(let i=0;i<201;i++)run({id:'secret'+i,user:'a',mode:'route',route:'secret',created:now-3000+i})
  run({id:'future',user:'a',mode:'solo',points,created:now+86400000})
  const profile=await request('a','profile')
  assert.equal(profile.recent.length,8)
  assert.ok(profile.recent.every(r=>!r.shareable))
  const preview=await read('result')
  assert.deepEqual({...preview},{id:'route',mode:'route',ms:8500,distance:220,eligible:1})
  assert.deepEqual({...await read('challenge')},{id:'sprint',mode:'solo',ms:8500,distance:60,eligible:0})
  assert.equal(await read('challenge','b'),null)
  db.exec("UPDATE routes SET public=0 WHERE id='open'")
  await assert.rejects(request('a','send',{room,nonce:'lost',kind:'result',run:preview.id}))
  await assert.rejects(request('a','send',{room,nonce:'bad',kind:'challenge',run:'bad'}))
  await assert.rejects(request('a','send',{room,nonce:'future',kind:'challenge',run:'future'}))
  await request('b','block',{id:'a'})
  await assert.rejects(read('result'))
})

test('old sprint cards and plans disappear from inbox and sharing while free routes stay visible',async t=>{
  const {db,request,settings,run,now}=fixture(t)
  const {id:room}=await request('a','create',{peer:'b'})
  await request('b','accept',{room})
  await settings('a')
  db.exec("UPDATE routes SET meters=75 WHERE id='open'")
  run({id:'course',mode:'route',route:'open',distance:75,user:'a',created:now-5000})
  run({id:'retired',mode:'solo',distance:75,user:'a',created:now-2000})
  for(const viewer of ['a','b']){
    const profile=await request(viewer,'profile',{id:'a'})
    assert.deepEqual(profile.recent.map(r=>r.id),['course'])
    assert.equal(profile.dna.endurance,75)
    assert.deepEqual(profile.records,{})
  }
  assert.equal((await request('a','share-preview',{room,kind:'result'})).id,'course')
  await assert.rejects(request('a','send',{room,nonce:'deny',kind:'result',run:'retired'}))
  await request('a','send',{room,nonce:'allow',kind:'result',run:'course'})
  const saved=db.prepare("INSERT INTO sr_posts(room,author,at,kind,body,nonce) VALUES(?,'a',?,?,?,?)")
  const old={id:'retired',distance:75,ms:8500}
  const add=(kind,body)=>saved.run(room,now,kind,JSON.stringify(body),kind).lastInsertRowid
  add('result',{result:{...old,mode:'solo'}})
  const challenge=add('challenge',{challenge:old})
  const plan=add('plan',{distance:75,mode:'duel',times:[now+60000]})
  const inbox=await request('b','inbox')
  assert.equal(inbox.rooms[0].unread,1)
  assert.deepEqual(inbox.events,[])
  const thread=await request('b','thread',{room})
  assert.deepEqual(thread.posts.map(post=>post.body.result.id),['course'])
  await assert.rejects(request('b','challenge',{room,post:challenge}))
  await assert.rejects(request('b','vote',{room,post:plan,choice:0}))
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sr_posts').get().n,4)
})
