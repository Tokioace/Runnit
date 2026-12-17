import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { transferOutfit, outfitTransport } from '../src/lib/accountOutfit.ts';
import { createAccountMutationGuard } from '../src/lib/accountMutationGuard.ts';
import { choices, initialLook } from '../src/street/motion/settings.ts';

const id = '10000000-0000-4000-8000-000000000001';
const look = { ...initialLook, model:1, top:2, hair:5 };
const key = 'runnit_outfit_v1';
const reply = (value, owner = id) => ({data:{user:{id:owner,user_metadata:{[key]:value}}},error:null});

function setup() {
  const guard = createAccountMutationGuard();
  guard.setAccount(id);
  const session = new AbortController();
  const dialog = new AbortController();
  const scope = {userId:id, session:session.signal, signal:dialog.signal, beginAccountMutation:()=>guard.begin(id)};
  return {scope, guard, session, dialog};
}

test('real SDK sends only outfit indices on explicit backup and clears only that field', async () => {
  const { scope } = setup();
  const baseline = {display_name:'Runner', runnit_profile_v1:{favorite:100}, walking_calibration:{version:1}};
  const user = {id, user_metadata:{...baseline}};
  let value = JSON.stringify({user, access_token:'synthetic',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600});
  const writes = [];
  const request = async (url,init)=>{
    assert.equal(new URL(url).pathname,'/auth/v1/user');
    if(init.method==='PUT'){
      assert.equal(init.redirect,'error');
      assert.equal(init.headers.Authorization,'Bearer synthetic');
      const {data}=JSON.parse(init.body);
      writes.push(data);
      if(data[key]===null) delete user.user_metadata[key];
      else Object.assign(user.user_metadata,data);
    }else assert.equal(init.method,'GET');
    return Response.json(user);
  };
  const client = createClient('https://outfit.invalid','synthetic',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,storage:{
      getItem:()=>value,setItem:(_,s)=>{value=s},removeItem:()=>{value=null},
    }},
    global:{fetch:request},
  });
  const run = (action,kit=look)=>transferOutfit(outfitTransport(client.auth,'https://outfit.invalid','synthetic',request),scope,action,kit);
  assert.equal(await run('load'),null);
  // Preserve the original six IDs and the single metadata field used by older clients.
  const accessories = ['Visier','Ohne','Stirnband','Headset','Kreolen','Pulse Shades','Sprint Shield','Alpine'];
  const expected = [];
  for (const [accessory,label] of accessories.entries()) {
    assert.equal(choices.accessory[accessory],label);
    const kit = {...look,accessory};
    assert.equal(Object.keys(kit).length,12);
    assert.deepEqual(await run('save',kit),kit);
    assert.deepEqual(await run('load'),kit);
    expected.push({[key]:kit});
  }
  assert.equal(await run('clear'),null);
  assert.deepEqual(writes,[...expected,{[key]:null}]);
  assert.deepEqual(user.user_metadata,baseline);
  assert.deepEqual(JSON.parse(value).user.user_metadata,baseline);
});

test('missing session, foreign identity and A-B-A transitions prevent writes', async()=>{
  for (const event of ['missing','other','switch','session','dialog']) {
    const {scope,guard,session,dialog} = setup();
    if(event==='missing') scope.session=undefined;
    let writes=0;
    const client={
      getUser:async()=>{
        if(event==='switch'){guard.setAccount('other');guard.setAccount(id)}
        if(event==='session')session.abort();
        if(event==='dialog')dialog.abort();
        return reply(null,event==='other'?'other':id);
      },
      updateUser:async()=>{writes++;return reply(look)},
    };
    await assert.rejects(transferOutfit(client,scope,'save',look));
    assert.equal(writes,0,event);
  }
});

test('session replacement while SDK waits for its lock blocks serialization', async()=>{
  const {scope,session}=setup();
  let sent=false;
  const client={
    getUser:async()=>reply(null),
    updateUser:async attributes=>{
      await Promise.resolve();
      session.abort();
      JSON.stringify(attributes);
      sent=true;
      return reply(look);
    },
  };
  await assert.rejects(transferOutfit(client,scope,'save',look));
  assert.equal(sent,false);
});

test('reject invalid, incomplete or extended outfits and wrong owner/value responses',async()=>{
  const invalidAccessories = [8,99,-1,6.5,'7',null].map(accessory=>({...look,accessory}));
  for(const raw of [{}, {...look,hair:-1}, {...look,model:2}, {...look,extra:1}, 'bad', ...invalidAccessories]) {
    const {scope}=setup();
    let writes=0;
    const client={getUser:async()=>reply(raw),updateUser:async()=>{writes++;return reply(look)}};
    await assert.rejects(transferOutfit(client,scope,'load',look));
    await assert.rejects(transferOutfit(client,scope,'save',raw));
    assert.equal(writes,0);
  }
  for(const response of [reply(look,'other'),reply(initialLook),reply(null)]) {
    const {scope}=setup();
    const client={getUser:async()=>reply(null),updateUser:async()=>response};
    await assert.rejects(transferOutfit(client,scope,'save',look));
  }
});

test('a downgraded visor cannot confirm a save even if every other field matches',async()=>{
  const {scope}=setup();
  const client={getUser:async()=>reply(look),updateUser:async()=>reply(look)};
  for(const accessory of [6,7]){
    await assert.rejects(transferOutfit(client,scope,'save',{...look,accessory}),/Outfit change unconfirmed/);
  }
});

test('a lost response permits one owner-scoped readback and never a second write',async()=>{
  for(const response of [reply(look),reply(look,'other'),reply(initialLook)]) {
    const {scope}=setup();
    let reads=0,writes=0;
    const client={
      getUser:async()=>++reads===1?reply(null):response,
      updateUser:async()=>{writes++;throw new Error('lost')},
    };
    const transfer=transferOutfit(client,scope,'save',look);
    if(response.data.user.id===id&&response.data.user.user_metadata[key]===look)
      assert.deepEqual(await transfer,look);
    else await assert.rejects(transfer);
    assert.deepEqual([reads,writes],[2,1]);
  }
});

test('closing a dialog cannot duplicate a pending write or apply a stale response',async()=>{
  const {scope,dialog}=setup();
  const started=Promise.withResolvers(),pending=Promise.withResolvers();
  let writes=0;
  const client={
    getUser:async()=>reply(null),
    updateUser:async()=>{writes++;started.resolve();return pending.promise},
  };
  const save=transferOutfit(client,scope,'save',look);
  await started.promise;
  dialog.abort();
  const next={...scope,signal:new AbortController().signal};
  await assert.rejects(transferOutfit(client,next,'clear',look));
  pending.resolve(reply(look));
  await assert.rejects(save);
  assert.equal(writes,1);
  assert.equal(await transferOutfit(client,next,'load',look),null);
});

test('a different session in SDK storage before the auth event cannot receive a backup or deletion',async()=>{
  for(const action of ['save','clear']) {
    const {scope}=setup();
    const session=(owner,token)=>JSON.stringify({access_token:token,refresh_token:'fixture',
      expires_at:Math.floor(Date.now()/1000)+3600,user:{id:owner,user_metadata:{}}});
    let storage=session(id,'A'),writes=0,reads=0;
    async function request(url,init){
      if(init.method==='PUT'){writes++;return Response.json({id:'B',user_metadata:{}})}
      reads++;
      assert.equal(new Headers(init.headers).get('authorization'),'Bearer A');
      storage=session('other','B');
      return Response.json({id,user_metadata:{[key]:look}});
    }
    const client=createClient('https://outfit.invalid','synthetic',{
      auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
        storage:{getItem:()=>storage,setItem:(_,s)=>{storage=s},removeItem:()=>{storage=null}}},
      global:{fetch:request},
    });
    const transport=outfitTransport(client.auth,'https://outfit.invalid','synthetic',request);
    await assert.rejects(transferOutfit(transport,scope,action,look));
    assert.deepEqual({writes,reads},{writes:0,reads:1});
  }
});
