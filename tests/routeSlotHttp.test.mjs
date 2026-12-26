import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRouteAdmission} from '../scripts/qa-route-slot-http.mjs';

const userId='00000000-0000-4000-8000-000000000071';
const session_id='10000000-0000-4000-8000-000000000071';
const token='test.'+Buffer.from(JSON.stringify({sub:userId,session_id})).toString('base64url');
const owner=token+'.a',refreshed=token+'.b';
const denied={status:200,data:{ok:false,generation:null,ttl_ms:0}};

async function probe(change){
  const events=[];
  const call=async(path,auth,version,body)=>{
    assert.equal(version,'test');
    const event=body.p_action??'duel';
    events.push(event);
    const step=events.length;
    const generation=step<4?12:13;
    if(path==='/duels'){
      assert.equal(auth,refreshed);
      assert.equal(body.target_distance_m,60);
      assert.equal(body.host_user_id,userId);
      assert.equal(body.status,'open');
      if(step===7&&change!=='duel')return {status:403,data:{code:'42501'}};
      return {status:201,data:null};
    }
    assert.equal(path,'/rpc/route_training_slot');
    assert.equal(auth,step===8||step===10?refreshed:owner);
    if(step===6&&change!=='stale')return denied;
    if(step===10&&change!=='reverse')return denied;
    return {status:200,data:{ok:true,generation,ttl_ms:event==='claim'?59000:0}};
  };
  await checkRouteAdmission({call,check:assert.ok,modern:'test',owner,refreshed,userId});
  return events;
}

test('the HTTP rehearsal checks both admission directions and a late cleanup after a lost reply',async()=>{
  assert.deepEqual(await probe(),['probe','claim','release','probe','claim','release','duel','release','duel','probe']);
});
test('a replaced reservation, an early lobby or training during a duel must fail the rehearsal',async()=>{
  await assert.rejects(probe('stale'),/old release denied/);
  await assert.rejects(probe('duel'),/training still excludes duel/);
  await assert.rejects(probe('reverse'),/open duel excludes training/);
});
