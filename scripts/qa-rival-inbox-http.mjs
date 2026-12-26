// Only called by the isolated 951 PostgREST exercise. Auth is synthetic.
// Both sides use the regular app adapters. Never print participants or text.
import {isDeepStrictEqual as same} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
import {rivalContacts} from '../src/db/rivalContacts.ts';
import {rivalInbox,markRivalSeen} from '../src/db/rivalInbox.ts';
import {rivalMessages,RivalMessagesDenied} from '../src/db/rivalMessages.ts';
import {rivalReportingAvailable} from '../src/db/rivalReporting.ts';
import {rivalDuelPlans} from '../src/db/rivalDuelPlans.ts';
import {rivalCalendar} from '../src/db/rivalCalendar.ts';
import {rivalDuelStart,RivalStartDenied} from '../src/db/rivalDuelStart.ts';
import {readyForDuel} from '../src/db/readyForDuel.ts';
import {abortMatchedDuel} from '../src/db/abortMatchedDuel.ts';
import {duelWriteAccess} from '../src/lib/duelWriteAccess.ts';
import {createDuelStartLatch} from '../src/lib/duelStartLatch.ts';

export async function checkRivalInbox({call,check,modern,runner,a,b,stale}){
  const writes=[];
  const lost={status:503,data:null,error:{message:'Offline'}};
  let dropped=false,lostAcceptance,lostMatch;
  function account(token,userId,peerId){
    let wait;
    const lifetime=createAuthSessionLifetime();
    const login={user:{id:userId},access_token:token,expires_at:Math.floor(Date.now()/1000)+90};
    const scope={userId,session:lifetime.update(login),signal:AbortSignal.timeout(15000)};
    const client={
      auth:{
        getSession:async()=>({data:{session:login},error:null}),
        getUser:async bearer=>({data:{user:bearer===token?login.user:null},error:null}),
      },
      rpc(name,args){
        if(name==='ready_for_duel'||name==='abort_duel'){
          check(lostMatch&&same(args,{p_duel_id:lostMatch}),'only the recovered private duel');
          let pinned=false;
          return {
            setHeader(key,value){
              check(!pinned&&key==='Authorization'&&value==='Bearer '+token,'lobby login');
              pinned=true;
              return this;
            },
            async abortSignal(signal){
              check(pinned,'pinned lobby request');
              writes.push(name);
              const reply=await call('/rpc/'+name,token,modern,args,signal);
              check(reply.status===200,'lobby HTTP '+reply.status);
              return {...reply,error:null};
            },
          };
        }
        check(['rival_contacts','rival_messages','rival_inbox','rival_reporting_available',
          'rival_duel_plans','rival_calendar','rival_duel_start'].includes(name),'social endpoint');
        check(name==='rival_reporting_available'?same(args,{}):args.p_user_id===userId,'social identity');
        return {setHeader(key,value){
          check(key==='Authorization'&&value==='Bearer '+token,'social bearer');
          let sprintHeader=false;
          return {
            setHeader(name,value){
              check(name==='X-Client-Info'&&value===modern&&!sprintHeader,'explicit sprint header');
              sprintHeader=true;
              return this;
            },
            async abortSignal(signal){
              const action=args.p_action;
              check((name==='rival_duel_start')===sprintHeader,'60 m check-in header');
              if(action && !['list','summary','probe'].includes(action))writes.push(action);
              const reply=await call('/rpc/'+name,token,modern,args,signal);
              check(reply.status===200,'social HTTP '+reply.status);
              if(name==='rival_duel_start'&&reply.data?.state==='waiting'){
                // Compare server leases before the app subtracts its variable round trip.
                if(action==='arrive')wait={id:args.p_plan_id,ttl:reply.data.ttl_ms};
                else check(wait?.id===args.p_plan_id&&reply.data.ttl_ms<=wait.ttl,'probe did not renew arrival');
              }
              if(name==='rival_duel_plans'&&action==='accept'&&!lostAcceptance&&reply.data?.ok===true){
                lostAcceptance=reply.data.plan;
                return lost;
              }
              if(action==='arrive'&&reply.data?.state==='matched'){
                check(!lostMatch,'one match only');
                lostMatch=reply.data.duel_id;
                return lost;
              }
              if(action==='send'&&!dropped&&reply.data?.ok===true){
                dropped=true;
                return lost;
              }
              return {...reply,error:null};
            },
          };
        }};
      },
    };
    return {
      async contact(state,action='list',peer){
        const contacts=await rivalContacts(client,scope,action,peer);
        check(contacts.length===1&&contacts[0].id===peerId&&contacts[0].state===state,'contact state '+state);
        return contacts[0];
      },
      async inbox(requests,unread,version,plan=false){
        for(const mode of ['summary','list']){
          const threads=mode==='list'&&(unread||plan)?[{peer_id:peerId,version,unread,plan}]:[];
          check(same(await rivalInbox(client,scope,mode),{requests,plans:Number(plan),unread,threads}),'private '+mode+' counts');
        }
      },
      plan:(peer,command)=>rivalDuelPlans(client,scope,peer,command),
      calendar:peer=>rivalCalendar(client,scope,[peer]),
      probe:(peer,plan)=>rivalDuelStart(client,scope,peer,plan),
      async arrive(peer,plan){
        const idle=await rivalDuelStart(client,scope,peer,plan);
        check(idle.state==='idle'&&idle.generation===1,'unoccupied appointment');
        // Node has no device. Supply only an empty, readable recovery store
        // while the app checks for another active duel or an unsent finish.
        check(!('window' in globalThis),'isolated Node process required');
        globalThis.window={localStorage:{getItem:()=>null}};
        try{
          return await rivalDuelStart(client,scope,peer,plan,{
            action:'arrive',attemptId:randomUUID(),generation:idle.generation,
          });
        }finally{delete globalThis.window;}
      },
      confirm:id=>readyForDuel(client,id,duelWriteAccess(scope.session,userId,login)),
      abort:id=>abortMatchedDuel(client,id,duelWriteAccess(scope.session,userId,login)),
      ready:()=>rivalReportingAvailable(client,scope),
      chat:(peer,command)=>rivalMessages(client,scope,peer,command),
      seen:(peer,message)=>markRivalSeen(client,scope,peer,message),
      close:()=>lifetime.close(),
    };
  }
  const first=account(a,runner(71),runner(72)),second=account(b,runner(72),runner(71));
  try{
    const available=await first.contact('available');
    const sent=await first.contact('outgoing','request',available);
    await second.inbox(1,0);
    const received=await second.contact('incoming');
    check(sent.version===received.version,'shared request');
    const inviter=await second.contact('accepted','accept',received);
    const invited=await first.contact('accepted');
    check(inviter.version===invited.version&&inviter.version!==sent.version,'accepted revision');
    await second.inbox(0,0);
    check(await first.ready()&&await second.ready(),'synthetic reporting gate');

    // Lose the first successful send response. Read back the exact outgoing
    // nonce once as AccountChat does on reconnect, without resending the text.
    const msg={text:'60 m im Park',clientId:randomUUID()};
    let failed=false;
    try{await first.chat(invited,msg);}catch{failed=true;}
    check(failed&&dropped,'lost chat receipt');
    const out=await first.chat(invited),incoming=await second.chat(inviter);
    check(out.messages.length===1&&!out.more&&same(out,incoming)&&
      out.messages[0].text===msg.text&&out.messages[0].client_id===msg.clientId&&
      out.messages[0].sender_id===runner(71),'single recovered message');
    await first.inbox(0,0);
    await second.inbox(0,1,inviter.version);
    const body={p_user_id:runner(72),p_action:'seen',p_peer_id:runner(71),
      p_version:inviter.version,p_through:incoming.messages[0].id};
    for(const token of [undefined,a,stale]){
      const denied=await call('/rpc/rival_inbox',token,modern,
        token===stale?{...body,p_user_id:runner(71),p_peer_id:runner(72)}:body);
      check([401,403].includes(denied.status)&&denied.data?.code==='42501','unauthorized read cursor');
    }
    await second.inbox(0,1,inviter.version);
    // The invitation and unread message must share one row. A lost
    // acceptance may only be recovered through a fresh read on each side.
    check(await first.plan(invited)===null,'no appointment before proposal');
    const slots=[Date.now()+300000,Date.now()+600000];
    const proposed=await first.plan(invited,{action:'propose',id:randomUUID(),distance:60,slots});
    const offer=await second.plan(inviter);
    check(proposed?.slot===null&&same(offer,proposed),'matching 60 m proposal');
    await second.inbox(0,1,inviter.version,true);
    let uncertain=false;
    try{await second.plan(inviter,{action:'accept',plan:offer,slot:slots[1]});}
    catch{uncertain=true;}
    check(uncertain&&lostAcceptance?.slot===slots[1]&&lostAcceptance.revision!==offer.revision,
      'server accepted the second slot before the response was lost');
    const hostPlan=await first.plan(invited),guestPlan=await second.plan(inviter);
    check(same(hostPlan,lostAcceptance)&&same(guestPlan,hostPlan)&&hostPlan.id===offer.id&&
      hostPlan.host_id===runner(71)&&hostPlan.distance===60&&same(hostPlan.slots,slots),'exact appointment after reconnect');
    for(const [side,peer] of [[first,invited],[second,inviter]]){
      const entries=await side.calendar(peer);
      check(entries.length===1&&entries[0].peer===peer&&same(entries[0].plan,hostPlan),'both calendars agree');
    }
    await second.inbox(0,1,inviter.version);
    await second.seen(inviter,incoming.messages[0]);
    await second.inbox(0,0);
    await second.chat(inviter,{text:'Bis gleich',clientId:randomUUID()});
    await first.inbox(0,1,invited.version);
    // Cancellation must fence the old revision even before a calendar reload.
    const arrived=await second.arrive(inviter,guestPlan);
    check(arrived.state==='waiting','one server arrival');
    const waiting=await second.probe(inviter,guestPlan);
    check(waiting.state==='waiting'&&waiting.generation===arrived.generation&&waiting.ttl_ms>0&&
      waiting.ttl_ms<=90000,'read-only check-in recovery');
    check(await first.plan(invited,{action:'cancel',plan:hostPlan})===null,'host cancellation');
    let retired=false;
    try{await second.probe(inviter,guestPlan);}catch(error){retired=error instanceof RivalStartDenied;}
    check(retired&&await second.plan(inviter)===null,'old appointment retired');
    check(!(await first.calendar(invited)).length&&!(await second.calendar(inviter)).length,'empty calendars after cancellation');

    // A second explicit invitation at the same time must have its own ID.
    // Neither check-in means Ready. Losing the second receipt must only
    // require reads, even though the calendar no longer contains the slot.
    const next=await first.plan(invited,{action:'propose',id:randomUUID(),distance:60,slots});
    const incomingPlan=await second.plan(inviter);
    check(next.id!==offer.id&&same(next,incomingPlan),'new offer after cancellation');
    const guest=await second.plan(inviter,{action:'accept',plan:incomingPlan,slot:slots[1]});
    const host=await first.plan(invited);
    check(same(guest,host)&&host.id===next.id&&host.slot===slots[1],'second confirmed appointment');
    check((await second.arrive(inviter,guest)).state==='waiting','guest waits for host');
    const lostReply=await first.arrive(invited,host).then(()=>false,()=>true);
    check(lostReply&&lostMatch,'host lost the committed pairing response');
    const pairing=await first.probe(invited,host);
    check(pairing.state==='matched'&&pairing.duel_id===lostMatch&&same(await second.probe(inviter,guest),pairing),
      'one match recovered on both sides');
    check(!(await first.calendar(invited)).length&&!(await second.calendar(inviter)).length,'paired appointment retired');
    await checkLobby({call,check,modern,runner,a,b,first,second,id:pairing.duel_id});
    for(const [side,peer,plan] of [[first,invited,host],[second,inviter,guest]]){
      check(await side.probe(peer,plan).then(()=>false,error=>error instanceof RivalStartDenied),
        'aborted lobby cannot be recovered');
    }
    await first.inbox(0,1,invited.version);
    await second.contact('blocked','block',inviter);
    await first.inbox(0,0);
    await first.contact('available');
    let blocked=false;
    try{await first.chat(invited);}catch(error){blocked=error instanceof RivalMessagesDenied;}
    check(blocked,'old chat denied after private stop');
    check(same(writes,['request','accept','send','propose','accept','seen','send','arrive','cancel',
      'propose','accept','arrive','arrive','ready_for_duel','ready_for_duel','abort_duel','block']),'no repeated social action');
  }finally{
    first.close();
    second.close();
  }
  console.log('[rematch-http] 60 m appointment recovered after lost acceptance, both calendars agree, stale check-in denied');
  console.log('[lobby-http] lost 60 m pairing recovered by both accounts, two explicit Ready actions, one start, abort confirmed');
  console.log('[inbox-http] two 60 m rivals, lost send recovered once, private read cursor and contact block verified');
}

async function checkLobby({call,check,modern,runner,a,b,first,second,id}){
  const fields='id,status,host_user_id,challenger_user_id,target_distance_m,host_ready,challenger_ready,start_at';
  const path='/duels?select='+fields+'&id=eq.'+id;
  const latches=[createDuelStartLatch(),createDuelStartLatch()];
  async function both(hostReady,guestReady,start,status='matched'){
    for(const [lane,token] of [a,b].entries()){
      const {data,status:code}=await call(path,token,modern);
      check(code===200&&same(data,[{id,status,host_user_id:runner(71),challenger_user_id:runner(72),
        target_distance_m:60,host_ready:hostReady,challenger_ready:guestReady,start_at:start}]),
        'same lobby and countdown for both runners: '+status);
      const latch=latches[lane];
      check(latch.acceptsIdentity(data[0])&&latch.accept(id,start),'start identity retained');
    }
  }
  await both(false,false,null);
  const one=await first.confirm(id);
  check(one.data?.id===id&&one.data.host_ready===true&&one.data.challenger_ready===false&&
    one.data.start_at===null,'host alone does not start the race');
  await both(true,false,null);
  const before=Date.now();
  const two=await second.confirm(id);
  const start=two.data?.start_at,epoch=Date.parse(start);
  check(two.data?.id===id&&two.data.host_ready===true&&two.data.challenger_ready===true&&
    epoch>=before+9999&&epoch<=Date.now()+10001,'one server countdown after both confirmations');
  await both(true,true,start);
  check(same(await second.abort(id),{id,status:'abandoned'}),'explicit participant abort');
  await both(true,true,start,'abandoned');
}
