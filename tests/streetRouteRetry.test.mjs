import test from 'node:test'
import assert from 'node:assert/strict'
import {database} from '../server/street.mjs'
import {routes} from '../server/routes.mjs'

const nonce='12345678-9abc-4def-b012-3456789abcde'
const course={name:'Sprint',points:[[0,0],[.001,0]],public:false}
function setup(t){
  const db=database()
  t.after(()=>db.close())
  for(const name of ['red','blue'])db.prepare('INSERT INTO users VALUES(?,?,?)').run(name,name,'synthetic')
  const save=(data,user='red')=>routes(db,user,'routes.save',{...course,nonce,...data})
  const count=()=>db.prepare('SELECT count(*) AS n FROM routes').get().n
  return {db,save,count}
}

test('a lost confirmation can be replayed and yields one stable UUIDv8 without replacing the course',t=>{
  const {db,save,count}=setup(t)
  save({ownerId:'red'}) // the first response was lost
  const first=db.prepare('SELECT rowid,* FROM routes').get()
  assert.equal(first.id,'841e5653-875c-8261-93f5-f4951cfc333f')
  const expected={id:first.id}
  assert.deepEqual(save({name:'  Sprint ',nonce:nonce.toUpperCase()}),expected)
  assert.deepEqual(save({ownerId:'red'}),expected)
  assert.equal(count(),1)
  assert.deepEqual(db.prepare('SELECT rowid,* FROM routes').get(),first)
  assert.throws(()=>routes(db,'blue','routes.detail',expected))
})

test('nonce scope comes from the authenticated account and an old editor cannot write as a new user',t=>{
  const {save,count}=setup(t)
  const red=save({})
  for(const ownerId of ['red',null,42,''])assert.throws(()=>save({ownerId},'blue'),/Konto geändert/)
  assert.throws(()=>save({ownerId:'red'},null))
  assert.equal(count(),1)
  const blue=save({ownerId:'blue'},'blue')
  assert.notEqual(red.id,blue.id)
  assert.deepEqual(save({},'blue'),blue)
  assert.equal(count(),2)
})

test('retries validate the exact route version and never restore withdrawn public access',t=>{
  const {db,save,count}=setup(t)
  const parent=save({nonce:undefined})
  const other=save({nonce:undefined,public:true},'blue')
  const data={public:true,parent:parent.id}
  const original=save(data)
  assert.deepEqual(save(data),original)
  for(const edit of [{name:'New'},{points:course.points.toReversed()},{public:false},{parent:null}]){
    assert.throws(()=>save({...data,...edit}),/Version weicht ab/)
  }
  assert.throws(()=>save({...data,parent:other.id}),/Keine eigene Version/)
  assert.throws(()=>save({...data,points:[[0,0],[0,0]]}),/Wegpunkte/)
  assert.equal(routes(db,'blue','routes.detail',original).parent,parent.id)
  routes(db,'red','routes.hide',original)
  assert.throws(()=>save(data),/Version weicht ab/)
  assert.throws(()=>routes(db,'blue','routes.detail',original))
  assert.equal(routes(db,'red','routes.detail',original).public,0)
  assert.equal(count(),3)
})

test('only UUIDv4 nonces are accepted and old clients can still create distinct versions',t=>{
  const {save,count}=setup(t)
  for(const invalid of [null,1,[nonce],{},'',nonce+' ',nonce.replace('-4','-8'),nonce.replace('-b','-7')]){
    assert.throws(()=>save({nonce:invalid}),/Speicherschlüssel/)
  }
  assert.equal(count(),0)
  const first=save({nonce:undefined})
  assert.match(first.id,/^[0-9a-f]{8}-[0-9a-f]{4}-4/)
  assert.notEqual(save({nonce:undefined}).id,first.id)
  assert.notEqual(save({}).id,save({nonce:nonce.replace('1','2')}).id)
  assert.equal(count(),4)
})
