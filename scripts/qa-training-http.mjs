// The isolated 951 job supplies its private PostgREST transport. Only the
// phone's receipt store, connection events and loss of the acknowledgement
// are simulated. Recovery has no write callback.
import {matchesGhostSave} from '../src/lib/ghostSaveResponse.ts';
import {rememberTrainingReceipt,trainingColumns,trainingReceipts} from '../src/lib/trainingReceipt.ts';
import {watchTrainingReceipts} from '../src/lib/trainingRecovery.ts';

export async function checkTrainingReceipts({call,check,modern,legacy,a,b,stale,rows}){
  const owner=rows[0].user_id;
  const byId=new Map(rows.map(row=>[row.id,row]));
  check(byId.size===3&&[50,60,100].every(d=>rows.some(row=>row.user_id===owner&&row.target_distance_m===d)),
    'three separate training attempts');
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const cache=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value),removeItem:key=>cache.delete(key),
  }});
  try{
    // Use the attempted payloads, never the received history, for the checksums.
    for(const row of rows)await rememberTrainingReceipt(row,()=>true);
    const pending=trainingReceipts(owner);
    check(pending.length===3&&pending.every(item=>byId.has(item.id)),'all reminders persisted');
    const path=item=>'/ghost_run_sessions?select='+trainingColumns(item.acceleration)+
      '&user_id=eq.'+owner+'&id=eq.'+item.id;

    // Knowing the exact run ID must not widen access to any measurement.
    for(const item of pending){
      for(const token of [b,undefined,stale]){
        const {status,data}=await call(path(item),token,modern);
        check((status===200&&Array.isArray(data)&&data.length===0)||
          ([401,403].includes(status)&&data?.code==='42501'),'private receipt denied to non-owner or expired session');
      }
      if(byId.get(item.id).target_distance_m===60){
        const {status,data}=await call(path(item),a,legacy);
        check(status===200&&Array.isArray(data)&&data.length===0,'60 m receipt hidden from 951');
      }
    }

    const win=Object.assign(new EventTarget(),{navigator:{onLine:false}});
    const doc=Object.assign(new EventTarget(),{visibilityState:'visible'});
    const done=Promise.withResolvers(),reads=[];
    const session=new AbortController();
    const watcher=watchTrainingReceipts(owner,session.signal,async(item,signal)=>{
      reads.push(item.id);
      const {status,data}=await call(path(item),a,modern,undefined,signal);
      if(status!==200||!Array.isArray(data)||data.length!==1||!matchesGhostSave(byId.get(item.id),data[0])){
        return {status,error:'unexpected training row',data:null};
      }
      return {status,error:null,data:data[0]};
    },state=>{
      if(!state.checking&&!state.offline)done.resolve(state);
    },win,doc);
    const timeout=setTimeout(()=>done.reject(Error('Training confirmation timed out')),10000);
    try{
      check(watcher&&reads.length===0,'no training lookup offline');
      win.navigator.onLine=true;
      win.dispatchEvent(new Event('online'));
      const result=await done.promise;
      check(result.remaining===0&&result.confirmed.length===3&&rows.every(row=>result.confirmed.some(
        item=>item.distance===row.target_distance_m&&item.elapsedMs===row.elapsed_ms)),
        'full summaries recovered after reconnect');
      win.dispatchEvent(new Event('online'));
      check(reads.length===3&&new Set(reads).size===3&&cache.size===0,'one read per run and reminders cleared');
    }finally{
      clearTimeout(timeout);
      session.abort();
      watcher?.close();
    }
  }finally{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else delete globalThis.localStorage;
  }
}
