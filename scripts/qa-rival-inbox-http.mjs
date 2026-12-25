// Only called by the isolated 951 PostgREST exercise. Auth is synthetic.
// Both sides use the regular app adapters. Never print participants or text.
import {isDeepStrictEqual as same} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
import {rivalContacts} from '../src/db/rivalContacts.ts';
import {rivalInbox,markRivalSeen} from '../src/db/rivalInbox.ts';
import {rivalMessages,RivalMessagesDenied} from '../src/db/rivalMessages.ts';
import {rivalReportingAvailable} from '../src/db/rivalReporting.ts';

export async function checkRivalInbox({call,check,modern,runner,a,b,stale}){
  const writes=[];
  const lost={status:503,data:null,error:{message:'Offline'}};
  let dropped=false;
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
        check(['rival_contacts','rival_messages','rival_inbox','rival_reporting_available'].includes(name),'social endpoint');
        check(name==='rival_reporting_available'?same(args,{}):args.p_user_id===userId,'social identity');
        return {setHeader(key,value){
          check(key==='Authorization'&&value==='Bearer '+token,'social bearer');
          return {async abortSignal(signal){
            const action=args.p_action;
            if(action && !['list','summary'].includes(action))writes.push(action);
            const reply=await call('/rpc/'+name,token,modern,args,signal);
            check(reply.status===200,'social HTTP '+reply.status);
            if(action==='send'&&!dropped&&reply.data?.ok===true){
              dropped=true;
              return lost;
            }
            return {...reply,error:null};
          }};
        }};
      },
    };
    return {
      async contact(state,action='list',peer){
        const contacts=await rivalContacts(client,scope,action,peer);
        check(contacts.length===1&&contacts[0].id===peerId&&contacts[0].state===state,'contact state '+state);
        return contacts[0];
      },
      async inbox(requests,unread,version){
        for(const mode of ['summary','list']){
          const threads=mode==='list'&&unread?[{peer_id:peerId,version,unread,plan:false}]:[];
          check(same(await rivalInbox(client,scope,mode),{requests,plans:0,unread,threads}),'private '+mode+' counts');
        }
      },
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
    await second.seen(inviter,incoming.messages[0]);
    await second.inbox(0,0);
    await second.chat(inviter,{text:'Bis gleich',clientId:randomUUID()});
    await first.inbox(0,1,invited.version);
    await second.contact('blocked','block',inviter);
    await first.inbox(0,0);
    await first.contact('available');
    let blocked=false;
    try{await first.chat(invited);}catch(error){blocked=error instanceof RivalMessagesDenied;}
    check(blocked,'old chat denied after private stop');
    check(same(writes,['request','accept','send','seen','send','block']),'no repeated social action');
  }finally{
    first.close();
    second.close();
  }
  console.log('[inbox-http] two 60 m rivals, lost send recovered once, private read cursor and contact block verified');
}
