import { isRecordedDistance } from './sprintDistance.ts';
import { isRecordedBy, type RaceHistoryItem, type StoredGhostSession } from './runnerHistory.ts';
type Point = { id:string; at:string; distance:number; mode:'duel'|'ghost'; speed:number|null; acceleration:number|null };
const positive=(v:number|null|undefined,max:number):number|null=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=max?v:null;
export function performanceHistory(races:readonly RaceHistoryItem[],ghosts:readonly StoredGhostSession[],asOfMs:number):Point[]{
 const points:Point[]=[];
 for(const r of races){
  if(!r.completed||r.archivedPersonal||!Number.isFinite(r.timeMs)||r.timeMs<=0||!isRecordedDistance(r.distanceM)||!isRecordedBy(r.occurredAt,asOfMs))continue;
  const speed=positive(r.maxSpeedMps,15), acceleration=positive(r.maxAccelMps2,60);
  if(speed!==null||acceleration!==null)points.push({id:'d-'+r.id,at:r.occurredAt,distance:r.distanceM,mode:'duel',speed:speed===null?null:speed*3.6,acceleration});
 }
 for(const g of ghosts){
  if(g.run_state!=='finished'||typeof g.elapsed_ms!=='number'||!Number.isFinite(g.elapsed_ms)||g.elapsed_ms<=0||!isRecordedDistance(g.target_distance_m)||!isRecordedBy(g.created_at,asOfMs))continue;
  const speed=positive(g.max_speed_mps,15), acceleration=positive(g.max_accel_mps2,60);
  if(speed!==null||acceleration!==null)points.push({id:'g-'+g.id,at:g.created_at,distance:g.target_distance_m,mode:'ghost',speed:speed===null?null:speed*3.6,acceleration});
 }
 return points.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id));
}
