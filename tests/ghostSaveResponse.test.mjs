import test from 'node:test';
import assert from 'node:assert/strict';
import {isUncertainGhostSave,isGhostAccelerationColumnMissing} from '../src/lib/ghostSaveResponse.ts';

const error={message:'Request failed'};
test('transport and gateway failures never authorize a blind insert retry',()=>{
 for(const status of [0,408,499,500,502,503,504,599,NaN,Infinity,200,302]){
  assert.equal(isUncertainGhostSave(status,error),true,String(status));
 }
});
test('ordinary explicit client rejections retain the retry path',()=>{
 for(const status of [400,401,403,404,409,422,429]){
  assert.equal(isUncertainGhostSave(status,error),false,String(status));
 }
});
test('only a successful HTTP response without an error confirms the save',()=>{
 for(const status of [200,201,204]) assert.equal(isUncertainGhostSave(status,null),false);
 for(const status of [0,199,302,400,500,NaN]) assert.equal(isUncertainGhostSave(status,null),true,String(status));
});

test('only explicit optional Ghost column rejection permits legacy save',()=>{
 const error={code:'PGRST204',message:"Could not find the 'max_accel_mps2' column of 'ghost_run_sessions' in the schema cache"};
 assert.equal(isGhostAccelerationColumnMissing(400,error),true);
 for(const status of [0,401,403,408,409,499,500,503])assert.equal(isGhostAccelerationColumnMissing(status,error),false);
 for(const e of [null,{...error,code:'23505'},{...error,message:"Could not find the 'max_speed_mps' column of 'ghost_run_sessions'"},{...error,message:"Could not find the 'max_accel_mps2' column of 'duel_results'"}])assert.equal(isGhostAccelerationColumnMissing(400,e),false);
});
