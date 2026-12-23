// Read the two completed races from the disposable 951 restore. Never create
// another race or resubmit a finish to obtain a receipt.
import {getDuelResults} from '../src/db/getDuelResults.ts';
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
