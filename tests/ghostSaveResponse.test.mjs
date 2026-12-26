import {createClient} from '@supabase/supabase-js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {isUncertainGhostSave,isGhostAccelerationColumnMissing} from '../src/lib/ghostSaveResponse.ts';

const error={message:'Request failed'};
test('transport and gateway failures never authorize a blind insert retry',()=>{
 for(const status of [0,408,499,500,502,503,504,599,NaN,Infinity,200,302]){
  assert.equal(isUncertainGhostSave(status,error,null),true,String(status));
 }
});
test('ordinary explicit client rejections retain the retry path',()=>{
 for(const status of [400,401,403,404,409,422,429]){
  assert.equal(isUncertainGhostSave(status,error,null),false,String(status));
 }
});
test('only a clean minimal insert receipt confirms a save without readback',()=>{
 assert.equal(isUncertainGhostSave(201,null,null),false);
 for(const status of [0,199,200,202,204,206,302,400,500,NaN]) assert.equal(isUncertainGhostSave(status,null,null),true,String(status));
 for(const data of [[],{},false,0,'',undefined]) assert.equal(isUncertainGhostSave(201,null,data),true);
 assert.equal(isUncertainGhostSave(201,undefined,null),true);
});

test('a gateway 404 normalized by PostgREST still needs exact private confirmation',async()=>{
 for(const [status,body,uncertain] of [[404,'[]',true],[404,'',true],[503,'',true],[200,'',true],
   [202,'',true],[204,null,true],[201,'[]',true],[201,'',false]]){
  let posts=0;
  const client=createClient('https://runnit-preview.invalid','offline',{
   auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
   global:{fetch:async()=>{posts++;return new Response(body,{status});}},
  });
  const reply=await client.from('ghost_run_sessions').insert({id:'fixture'});
  assert.equal(posts,1);
  assert.equal(isUncertainGhostSave(reply.status,reply.error,reply.data),uncertain,
    'HTTP '+status+' '+body+' returned '+reply.status);
 }
});

test('only explicit optional Ghost column rejection permits legacy save',()=>{
 const error={code:'PGRST204',message:"Could not find the 'max_accel_mps2' column of 'ghost_run_sessions' in the schema cache"};
 assert.equal(isGhostAccelerationColumnMissing(400,error),true);
 for(const status of [0,401,403,408,409,499,500,503])assert.equal(isGhostAccelerationColumnMissing(status,error),false);
 for(const e of [null,{...error,code:'23505'},{...error,message:"Could not find the 'max_speed_mps' column of 'ghost_run_sessions'"},{...error,message:"Could not find the 'max_accel_mps2' column of 'duel_results'"}])assert.equal(isGhostAccelerationColumnMissing(400,e),false);
});
