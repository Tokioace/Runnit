import { isSprintDistance } from './sprintDistance.ts';
import { withRequestDeadline } from './requestDeadline.ts';

// Read-only recovery after the process has gone away. Keep neither a
// replayable request nor the actual measurements in persistent storage.
export type TrainingReceipt = { id:string; at:number; acceleration:boolean; digest:string };
const limit=3;
const lifetime=24*60*60*1000;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const key=(owner:string)=>'runnit:training-receipts:v1:'+owner;
const columns='id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,max_speed_mps,motion_permission,interrupted,source';
export const trainingColumns=(acceleration:boolean)=>columns+(acceleration?',max_accel_mps2':'');

function store(owner:string,items:TrainingReceipt[]){
  try{
    if(items.length)localStorage.setItem(key(owner),JSON.stringify(items));
    else localStorage.removeItem(key(owner));
  }catch{ /* The current measurement still has its in-memory confirmation path. */ }
}

function read(owner:string,now:number):TrainingReceipt[]|undefined{
  if(!uuid.test(owner))return [];
  try{
    const raw=localStorage.getItem(key(owner));
    if(!raw)return [];
    const items:unknown=raw.length<=2048?JSON.parse(raw):null;
    if(!Array.isArray(items)||items.length>limit)return [];
    const valid:TrainingReceipt[]=[];
    for(const entry of items){
      if(!entry||typeof entry.id!=='string'||!uuid.test(entry.id)||typeof entry.acceleration!=='boolean'||
         !Number.isSafeInteger(entry.at)||entry.at>now||now-entry.at>=lifetime||
         typeof entry.digest!=='string'||!/^[a-f0-9]{64}$/.test(entry.digest)||
         valid.some(item=>item.id===entry.id))continue;
      const {id,at,digest,acceleration}=entry;
      valid.push({id,at,digest,acceleration});
    }
    if(valid.length!==items.length)store(owner,valid);
    return valid;
  }catch{return undefined;}
}

export function trainingReceipts(owner:string,now=Date.now()){
  return read(owner,now)??[];
}

export function forgetTrainingReceipt(owner:string,id:string){
  const items=trainingReceipts(owner);
  if(items.some(item=>item.id===id))store(owner,items.filter(item=>item.id!==id));
}

async function fingerprint(row:Record<string,unknown>,acceleration:boolean){
  const values=trainingColumns(acceleration).split(',').map(field=>{
    const value=row[field];
    if(!Object.prototype.hasOwnProperty.call(row,field)||
       !(typeof value==='string'||typeof value==='boolean'||Number.isFinite(value)))throw Error('Incomplete receipt');
    return value;
  });
  const bytes=new TextEncoder().encode(JSON.stringify(values));
  const result=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,'0')).join('');
}

function finished(row:Record<string,unknown>){
  return row.run_state==='finished'&&row.interrupted===false&&row.source==='ios-web-beta'&&
    isSprintDistance(row.target_distance_m)&&typeof row.elapsed_ms==='number'&&Number.isSafeInteger(row.elapsed_ms)&&row.elapsed_ms>0;
}

export async function rememberTrainingReceipt(row:Record<string,unknown>,current:()=>boolean){
  const {id,user_id:owner}=row;
  if(!finished(row)||typeof id!=='string'||!uuid.test(id)||typeof owner!=='string'||!uuid.test(owner)||!current())return;
  try{
    const acceleration='max_accel_mps2' in row;
    const digest=await withRequestDeadline(()=>fingerprint(row,acceleration),500);
    if(!current())return;
    const at=Date.now();
    const items=read(owner,at);
    if(!items)return;
    const previous=items.filter(item=>item.id!==id);
    store(owner,[{id,at,digest,acceleration},...previous].slice(0,limit));
  }catch{ /* An unavailable digest must never prevent the original save. */ }
}

export async function matchTrainingReceipt(owner:string,item:TrainingReceipt,row:unknown){
  if(!row||typeof row!=='object'||Array.isArray(row))return false;
  const data=row as Record<string,unknown>;
  if(data.user_id!==owner||data.id!==item.id||!finished(data))return false;
  try{return item.digest===await withRequestDeadline(()=>fingerprint(data,item.acceleration),1000);}
  catch{return false;}
}
