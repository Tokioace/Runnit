// Read the two completed races from the disposable 951 restore. Never create
// another race or resubmit a finish to obtain a receipt.
import {getDuelResults} from '../src/db/getDuelResults.ts';
import {getHistoryPairBatch} from '../src/db/getHistoryPairBatch.ts';
import {hasUniqueOwnedHistoryRows,hasRequestedDuelMetadata,raceHistoryFromServer} from '../src/lib/runnerHistory.ts';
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
  const match=await call('/duels?select=id&target_distance_m=eq.60&status=eq.completed&limit=2',a,modern);
  check(match.status===200&&Array.isArray(match.data)&&match.data.length===1,'one finished 60 m duel');
  const current=match.data[0]?.id;
  check(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(current)&&current!==archive,'distinct 60 m race');
  for(const [id,distance,times,meters] of [
    [archive,75,[12581,12582],[75.25,75.5]],
    [current,60,[9001,9002],[61.4,60.3]]
  ]){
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
      const initial=await exact(recovery,distance===75?legacy:modern);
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
      check(isSprintDistance(distance)===(id===current),'archived finish cannot become a new sprint');
      if(id===current){
        const display=duelComparison(mine.time_ms,peer.time_ms);
        check(determineDuelOutcome(pair,owner,confirmed.status)===(lane===0?'won':'lost')&&
          display.gap==='1 ms'&&display.mine===(lane===0?'9,001 s':'9,002 s')&&display.mine!==display.rival,
          '60 m photo finish from both perspectives');
      }
    }
    const missing=await results(stale);
    check(missing.status===200&&Array.isArray(missing.data)&&missing.data.length===0,'inactive session result isolation');
    const guest=await results(undefined);
    check([401,403].includes(guest.status)&&guest.data?.code==='42501','guest result access denied, HTTP '+guest.status);
  }
  return current;
}

// Reopen Meine Rennen after both traces were withdrawn. The native build
// reads individual pairs. Check the staged batch against the same history
// independently, without enabling that path in the app.
export async function checkWithdrawnHistory({call,check,modern,runner,a,b,stale,duelId}){
  const fields='duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json,duels!inner(target_distance_m)';
  const ownPath=user=>'/duel_results?select='+fields+'&user_id=eq.'+user+
    '&duels.target_distance_m=in.(50,60,100)&order=created_at.desc,duel_id.desc&limit=150';
  for(const [lane,token] of [a,b].entries()){
    const owner=runner(71+lane),peer=runner(72-lane);
    const own=await call(ownPath(owner),token,modern);
    check(own.status===200&&Array.isArray(own.data)&&own.data.length===1&&
      hasUniqueOwnedHistoryRows(own.data,'duel_id',owner)&&own.data[0].duel_id===duelId&&
      own.data[0].duels?.target_distance_m===60,'filtered owner history after withdrawal, HTTP '+own.status);
    const meta=await call('/duels?select=id,status,target_distance_m,host_user_id,challenger_user_id,created_at&id=in.('+duelId+')',token,modern);
    check(meta.status===200&&Array.isArray(meta.data)&&meta.data.length===1&&
      hasRequestedDuelMetadata(meta.data,[duelId],owner),'owner history metadata');
    const client={rpc(name,args){
      check(['get_duel_results','get_duel_history_pairs'].includes(name),'history reads only');
      return {async abortSignal(signal){
        const reply=await call('/rpc/'+name,token,modern,args,signal);
        check(reply.status===200,'paired history HTTP '+reply.status);
        return {...reply,error:null};
      }};
    }};
    const single=await getDuelResults(client,duelId);
    const batch=await getHistoryPairBatch(client,[duelId],AbortSignal.timeout(5000));
    for(const pairs of [new Map([[duelId,single.data]]),batch]){
      const races=raceHistoryFromServer(owner,own.data,meta.data,pairs);
      const rows=accountHistory(races,[],Date.now());
      const row=rows[0];
      check(rows.length===1&&row.mode==='duel'&&row.id===duelId&&row.distance===60&&
        row.ms===9001+lane&&row.opponentMs===9002-lane&&row.outcome===(lane?'lost':'won')&&
        races[0].opponentUserId===peer&&duelComparison(row.ms,row.opponentMs).gap==='1 ms',
        'reopened result must retain the exact verdict without either trace');
    }
    for(const denied of [lane?a:b,stale]){
      const reply=await call(ownPath(owner),denied,modern);
      check(reply.status===200&&Array.isArray(reply.data)&&reply.data.length===0,'private history denied');
    }
  }
  console.log('[history-http] both 60 m verdicts retained after withdrawal, 1 ms gap, single and batch reads, private rows isolated');
}
