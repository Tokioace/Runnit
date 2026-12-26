// Read the four completed races from the disposable 951 restore. Never create
// another race or resubmit a finish to obtain a receipt.
import {getDuelResults} from '../src/db/getDuelResults.ts';
import {getHistoryPairBatch} from '../src/db/getHistoryPairBatch.ts';
import {calculateActivityTotals,currentLocalWeekStart,hasUniqueOwnedHistoryRows,hasRequestedDuelMetadata,raceHistoryFromServer} from '../src/lib/runnerHistory.ts';
import {accountHistory} from '../src/lib/accountHistory.ts';
import {createDuelStartLatch} from '../src/lib/duelStartLatch.ts';
import {createDuelFinishEvidence} from '../src/lib/duelFinishEvidence.ts';
import {determineDuelOutcome,validateDuelResultRows} from '../src/lib/duelOutcome.ts';
import {duelComparison} from '../src/lib/raceTimeDisplay.ts';
import {isSprintDistance} from '../src/lib/sprintDistance.ts';

const archive='30000000-0000-4000-8000-000000000075';
const recovery='id,status,host_user_id,challenger_user_id,start_at,target_distance_m,host_ready,challenger_ready';
const finish='id,status,host_user_id,challenger_user_id,target_distance_m,start_at';

export async function checkDuelFinishes({call,check,modern,legacy,runner,a,b,stale}){
  const sprints=[];
  for(const [distance,times,meters] of [
    [50,[7510,7500],[50.4,50.2]],
    [60,[9001,9002],[61.4,60.3]],
    [100,[14010,14020],[100.4,100.2]]
  ]){
    const match=await call('/duels?select=id&target_distance_m=eq.'+distance+'&status=eq.completed&limit=2',a,modern);
    const id=match.data?.[0]?.id;
    check(match.status===200&&Array.isArray(match.data)&&match.data.length===1&&
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)&&id!==archive&&!sprints.some(r=>r.id===id),
      'one distinct finished '+distance+' m duel');
    sprints.push({id,distance,times,meters});
  }
  const archived={id:archive,distance:75,times:[12581,12582],meters:[75.25,75.5]};
  for(const {id,distance,times,meters} of [archived,...sprints]){
    // Use the app's RPC adapter, including its abort signal and parameter name.
    const results=token=>getDuelResults({rpc(name,body){
      check(name==='get_duel_results'&&body.p_duel_id===id&&Object.keys(body).length===1,'exact results request');
      return {abortSignal:signal=>call('/rpc/'+name,token,modern,body,signal)};
    }},id);
    for(const [lane,token] of [a,b].entries()){
      const owner=runner(71+lane), other=runner(72-lane);
      async function exact(fields,version){
        const {status,data}=await call('/duels?select='+fields+'&id=eq.'+id,token,version);
        const row=data?.[0];
        check(status===200&&Array.isArray(data)&&data.length===1&&row?.id===id&&
          row.status==='completed'&&row.host_user_id===runner(71)&&row.challenger_user_id===runner(72)&&
          row.target_distance_m===distance&&Number.isFinite(Date.parse(row.start_at)),
          distance+' m exact duel status, HTTP '+status);
        return row;
      }
      // Keep the archived start across the change of client header. The
      // 60 m race is recovered only by the current build.
      const wasLegacy=distance===75||(distance===50&&lane===0)||(distance===100&&lane===1);
      const initial=await exact(recovery,wasLegacy?legacy:modern);
      const pending={duelId:id,startedAt:Date.parse(initial.start_at),targetDistanceM:distance};
      const latch=createDuelStartLatch(),evidence=createDuelFinishEvidence(distance);
      const row=await exact(recovery,modern);
      check(latch.acceptsIdentity(row,pending)&&latch.accept(id,row.start_at),'restored start and distance');
      const confirmed=await exact(finish,modern);
      check(latch.matchesStartedRace(confirmed)&&evidence.acceptsRace(confirmed),'finish race identity');
      const {status,data}=await results(token);
      const pair=validateDuelResultRows(data,row.host_user_id,row.challenger_user_id);
      check(status===200&&pair?.length===2&&evidence.acceptsTimes(pair),distance+' m result pair, HTTP '+status);
      const mine=pair.find(r=>r.user_id===owner),peer=pair.find(r=>r.user_id===other);
      check(mine.time_ms===times[lane]&&peer.time_ms===times[1-lane]&&
        mine.distance_m===meters[lane]&&peer.distance_m===meters[1-lane]&&peer.metrics_json===null,
        distance+' m measurements and opponent privacy');
      check(isSprintDistance(distance)===(id!==archive),'archived finish cannot become a new sprint');
      if(id!==archive){
        const display=duelComparison(mine.time_ms,peer.time_ms);
        const outcome=times[lane]<times[1-lane]?'won':'lost';
        const clock=distance===60?['9,001 s','9,002 s']:distance===50?['7,51 s','7,50 s']:['14,01 s','14,02 s'];
        check(determineDuelOutcome(pair,owner,confirmed.status)===outcome&&
          display.gap===(distance===60?'1 ms':'10 ms')&&display.mine===clock[lane]&&display.rival===clock[1-lane],
          distance+' m finish from both perspectives');
      }
    }
    const missing=await results(stale);
    check(missing.status===200&&Array.isArray(missing.data)&&missing.data.length===0,'inactive session result isolation');
    const guest=await results(undefined);
    check([401,403].includes(guest.status)&&guest.data?.code==='42501','guest result access denied, HTTP '+guest.status);
  }
  return sprints;
}

// Reopen Meine Rennen after all three pairs of traces were withdrawn. The native build
// reads individual pairs. Check the staged batch against the same history
// independently, without enabling that path in the app.
export async function checkWithdrawnHistory({call,check,modern,runner,a,b,stale,sprints}){
  const personalRaces=new Map();
  const ids=sprints.map(r=>r.id);
  const fields='duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json,duels!inner(target_distance_m)';
  const ownPath=user=>'/duel_results?select='+fields+'&user_id=eq.'+user+
    '&duels.target_distance_m=in.(50,60,100)&order=created_at.desc,duel_id.desc&limit=150';
  for(const [lane,token] of [a,b].entries()){
    const owner=runner(71+lane),peer=runner(72-lane);
    const own=await call(ownPath(owner),token,modern);
    check(own.status===200&&Array.isArray(own.data)&&own.data.length===3&&
      hasUniqueOwnedHistoryRows(own.data,'duel_id',owner)&&sprints.every(({id,distance})=>
        own.data.some(r=>r.duel_id===id&&r.duels?.target_distance_m===distance)),
      'filtered owner history after withdrawal, HTTP '+own.status);
    const meta=await call('/duels?select=id,status,target_distance_m,host_user_id,challenger_user_id,created_at&id=in.('+ids.join(',')+')',token,modern);
    check(meta.status===200&&Array.isArray(meta.data)&&meta.data.length===3&&
      hasRequestedDuelMetadata(meta.data,ids,owner),'owner history metadata');
    const client={rpc(name,args){
      check(['get_duel_results','get_duel_history_pairs'].includes(name),'history reads only');
      return {async abortSignal(signal){
        const reply=await call('/rpc/'+name,token,modern,args,signal);
        check(reply.status===200,'paired history HTTP '+reply.status);
        return {...reply,error:null};
      }};
    }};
    const singles=new Map();
    for(const id of ids)singles.set(id,(await getDuelResults(client,id)).data);
    const batch=await getHistoryPairBatch(client,ids,AbortSignal.timeout(5000));
    for(const pairs of [singles,batch]){
      const races=raceHistoryFromServer(owner,own.data,meta.data,pairs);
      if(pairs===singles)personalRaces.set(owner,races);
      const now=Date.now();
      const rows=accountHistory(races,[],now);
      const totals=calculateActivityTotals(races,[],currentLocalWeekStart(new Date(now)),now);
      check(totals.completedDuels===3&&totals.wins===2-lane&&totals.losses===1+lane&&totals.ties===0&&
        totals.best50Ms===(lane?7500:7510)&&totals.best60Ms===9001+lane&&totals.best100Ms===(lane?14020:14010),
        'private sprint totals and best times after replay withdrawal');
      check(rows.length===3,'only current sprint distances in account history');
      for(const {id,distance,times} of sprints){
        const row=rows.find(item=>item.id===id);
        check(row?.mode==='duel'&&row.distance===distance&&row.ms===times[lane]&&row.opponentMs===times[1-lane]&&
          row.outcome===(times[lane]<times[1-lane]?'won':'lost')&&races.find(r=>r.id===id)?.opponentUserId===peer&&
          duelComparison(row.ms,row.opponentMs).gap===(distance===60?'1 ms':'10 ms'),
          distance+' m reopened result must retain the exact verdict without either trace');
      }
    }
    for(const denied of [lane?a:b,stale]){
      const reply=await call(ownPath(owner),denied,modern);
      check(reply.status===200&&Array.isArray(reply.data)&&reply.data.length===0,'private history denied');
    }
  }
  console.log('[history-http] 50/60/100 m verdicts, wins and best times retained for both runners after withdrawal, 10/1/10 ms gaps, single and batch reads, private rows isolated');
  return personalRaces;
}
