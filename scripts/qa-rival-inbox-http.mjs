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

export async function checkRivalInbox({call,check,modern,runner,a,b,stale}){
  const writes=[];
  const lost={status:503,data:null,error:{message:'Offline'}};
  let dropped=false,lostAcceptance;
  function account(token,userId,peerId){
    const lifetime=createAuthSessionLifetime();
    const login={user:{id:userId},access_token:token,expires_at:Math.floor(Date.now()/1000)+90};
    const scope={userId,session:lifetime.update(login),signal:AbortSignal.timeout(15000)};
    const client={
      auth:{
        getSession:async()=>({data:{session:login},error:null}),
        getUser:async bearer=>({data:{user:bearer===token?login.user:null},error:null}),
      },
      rpc(name,args){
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
              if(name==='rival_duel_plans'&&action==='accept'&&reply.data?.ok===true){
                check(!lostAcceptance,'one acceptance only');
                lostAcceptance=reply.data.plan;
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
    // Model an arrival from the other device via the isolated HTTP gateway.
    // The app checks it by reading only. Cancellation must fence the old
    // revision even if the participant has not reloaded the appointment.
    const idle=await second.probe(inviter,guestPlan);
    check(idle.state==='idle'&&idle.generation===1,'unoccupied appointment');
    const arrival={p_user_id:runner(72),p_action:'arrive',p_peer_id:runner(71),p_version:inviter.version,
      p_plan_id:guestPlan.id,p_revision:guestPlan.revision,p_attempt_id:randomUUID(),p_generation:idle.generation};
    const arrived=await call('/rpc/rival_duel_start',b,modern,arrival);
    check(arrived.status===200&&arrived.data?.state==='waiting','one server arrival');
    const waiting=await second.probe(inviter,guestPlan);
    check(waiting.state==='waiting'&&waiting.generation===idle.generation&&waiting.ttl_ms>0&&
      waiting.ttl_ms<=arrived.data.ttl_ms,'read-only check-in recovery');
    check(await first.plan(invited,{action:'cancel',plan:hostPlan})===null,'host cancellation');
    let retired=false;
    try{await second.probe(inviter,guestPlan);}catch(error){retired=error instanceof RivalStartDenied;}
    check(retired&&await second.plan(inviter)===null,'old appointment retired');
    check(!(await first.calendar(invited)).length&&!(await second.calendar(inviter)).length,'empty calendars after cancellation');
    await first.inbox(0,1,invited.version);
    await second.contact('blocked','block',inviter);
    await first.inbox(0,0);
    await first.contact('available');
    let blocked=false;
    try{await first.chat(invited);}catch(error){blocked=error instanceof RivalMessagesDenied;}
    check(blocked,'old chat denied after private stop');
    check(same(writes,['request','accept','send','propose','accept','seen','send','cancel','block']),'no repeated social action');
  }finally{
    first.close();
    second.close();
  }
  console.log('[rematch-http] 60 m appointment recovered after lost acceptance, both calendars agree, stale check-in denied');
  console.log('[inbox-http] two 60 m rivals, lost send recovered once, private read cursor and contact block verified');
}
