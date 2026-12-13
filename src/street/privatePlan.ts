import { isSprintDistance } from '../lib/sprintDistance.ts'

// Routing context only. Room membership, the agreed time, recipient and
// distance are checked against the direct conversation on the server.
export type SprintPlan = {
  post:number;room:string;slot:number;host:string;peer:string;name:string;distance:number
}
export function readPlan(search:string,state:unknown,userId?:string):SprintPlan|undefined {
  const params=new URLSearchParams(search)
  const p=(state as {plan?:SprintPlan}|null)?.plan
  if(!p||!userId||!Number.isSafeInteger(p.post)||String(p.post)!==params.get('private')||
    !Number.isSafeInteger(p.slot)||!isSprintDistance(p.distance)||String(p.distance)!==params.get('distance')||
    ![p.host,p.peer,p.name,p.room].every(v=>typeof v==='string'&&v.length>0&&v.length<=64)||
    p.host===p.peer||![p.host,p.peer].includes(userId))return
  return p
}
