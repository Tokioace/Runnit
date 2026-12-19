import { sprintRouteRedirect } from '../lib/sprintNavigation.ts'
import { isSprintDistance } from '../lib/sprintDistance.ts'

// The agreed slot authorizes a private start strictly inside ±1 hour.
export const PRIVATE_START_WINDOW_MS = 60 * 60 * 1000

// Routing context only. Room membership, the agreed time, recipient and
// distance are checked against the direct conversation on the server.
export type SprintPlan = {
  post:number;room:string;slot:number;host:string;peer:string;name:string;distance:number
}
export function readPlan(search:string,state:unknown,userId?:string):SprintPlan|undefined {
  if(sprintRouteRedirect('/map',search))return
  const params=new URLSearchParams(search)
  const p=(state as {plan?:SprintPlan}|null)?.plan
  if(!p||!userId||!Number.isSafeInteger(p.post)||p.post<=0||params.get('private')!=='1'||
    !Number.isSafeInteger(p.slot)||!isSprintDistance(p.distance)||String(p.distance)!==params.get('distance')||
    ![p.host,p.peer,p.name,p.room].every(v=>typeof v==='string'&&v.length>0&&v.length<=64)||
    p.host===p.peer||![p.host,p.peer].includes(userId))return
  return p
}

// Demo events have a room of their own. A saved crew plan instead points
// to its post, including plans older than the most recent page of messages.
export function eventPath(event:{room:string,id?:number}){
  const query=new URLSearchParams({room:event.room});
  if(event.id && Number.isSafeInteger(event.id) && event.id>0)query.set('post',String(event.id));
  return '/rivals?'+query;
}
