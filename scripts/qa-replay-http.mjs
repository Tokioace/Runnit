// Run the actual TypeScript replay client, including its session and time checks.
// Only the two Auth reads are synthetic. Each RPC crosses the private HTTP socket.
import {isDeepStrictEqual as same} from 'node:util';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
import {duelReplay} from '../src/db/duelReplay.ts';
import {replaySplits,sectionTimes,pairedSections} from '../src/street/motion/replaySections.ts';

// Synthetic progress only. The short races have an observation on the
// last sector boundary in opposite lanes. The 100 m has one inside it.
const fixtures={
  50:{step:1875,lanes:[[0,12,24,37.5,50],[0,13,25,37,50]],last:[1885,null]},
  60:{step:2250,lanes:[[0,13.5,29,44.5,60],[0,14,28,45,60]],last:[null,2252]},
  100:{step:1750,lanes:[[0,12,25,37,50,62,74,87.5,100],[0,12,25,37,50,62,75,87.5,100]],last:[3380,3520]}
};

export async function checkReplay({call,check,modern,runner,a,b,duelId,distance,times}){
  const {step,lanes,last:durations}=fixtures[distance];
  const sections=run=>sectionTimes(replaySplits(run.points,distance,run.timeMs),run.points);
  const look={model:1,face:1,skin:3,hair:5,tint:1,build:1,top:2,legs:3,shoes:0,accessory:7,accent:3,fabric:0};
  function participant(n,token,timeMs,opponentMs,distances){
    const userId=runner(n), lifetime=createAuthSessionLifetime();
    const login={user:{id:userId},access_token:token,expires_at:Math.floor(Date.now()/1000)+90};
    const run={timeMs,points:distances.map((m,i)=>({ms:i===distances.length-1?timeMs:i*step,m}))};
    const scope={userId,duelId,distance,ms:timeMs,opponentMs,run,look,
      session:lifetime.update(login),signal:AbortSignal.timeout(30000)};
    const client={
      auth:{
        getSession:async()=>({data:{session:login},error:null}),
        getUser:async value=>({data:{user:value===token?login.user:null},error:null})
      },
      rpc(name,body){
        check(name==='duel_replay'&&body.p_user_id===userId&&body.p_duel_id===duelId,'replay dispatch');
        if(body.p_action==='share')check(same(body.p_run,run),'trace consent must exclude outfit');
        return {setHeader(key,value){
          check(key==='Authorization'&&value==='Bearer '+token,'replay session header');
          return {async abortSignal(signal){
            const {status,data}=await call('/rpc/duel_replay',token,modern,body,signal);
            check(status===200,'replay HTTP '+status);
            return {status,data,error:null};
          }};
        }};
      }
    };
    return {run,close:()=>lifetime.close(),async expect(action,state){
      const reply=await duelReplay(client,scope,action);
      check(reply.state===state,action+' expected '+state);
      if(state!=='ready'||!action.startsWith('take')){
        check(same(reply,{state,mine:null,peer:null}),'unexpected replay payload');
      }
      return reply;
    }};
  }
  const first=participant(71,a,times[0],times[1],lanes[0]);
  const second=participant(72,b,times[1],times[0],lanes[1]);
  try{
    await first.expect('status','available');
    await first.expect('share','waiting');
    await first.expect('take','waiting');
    await second.expect('take_look','available');
    await second.expect('look_support','available');
    await second.expect('share_look','ready');
    for(const [self,peer] of [[first,second],[second,first]]){
      for(const action of ['take','take_look']){
        const reply=await self.expect(action,'ready');
        check(same(reply.mine,self.run)&&same(reply.peer,peer.run),'finish times and lanes');
        // The synthetic finish alone cannot justify a split or a sector win.
        const last=pairedSections(sections(reply.mine),sections(reply.peer))[3];
        const lane=self===first?0:1;
        const faster=distance===100?(lane===0?'own':'other'):null;
        check(last?.faster===faster&&last.duration===durations[lane]&&last.other===durations[1-lane],
          distance+' m final observations and sector leader follow their lanes');
        const expected=action==='take_look'&&self===first?look:undefined;
        check(same(reply.rivalLook,expected),'opponent outfit consent');
        check(reply.remainingMs>0&&reply.remainingMs<=600000,'replay expiration');
      }
    }
    console.log('[replay-http]',distance,'m final section from both sides (ms)',durations);
    await first.expect('revoke','closed');
    await first.expect('take','closed');
    await second.expect('take_look','closed');
    await second.expect('share_look','closed');
    console.log('[replay-http]',distance,'m TypeScript client, both lanes, optional outfit consent and closed replay verified');
  }finally{
    first.close();
    second.close();
  }
}
