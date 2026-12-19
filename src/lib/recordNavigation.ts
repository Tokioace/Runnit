import { SPRINT_DISTANCES, duelMapEntry, isSprintDistance, requestedSprint, type SprintDistance } from './sprintDistance.ts';

export type RecordTab = 'rivals' | 'ladder' | 'records';

// Replace unsupported or ambiguous bookmarks before mounting a board or
// loading any times. Drop the whole query, including private return values.
export function invalidRankingDistance(params:URLSearchParams) {
  const values=params.getAll('distance');
  return values.length>1 || (values.length===1 && !SPRINT_DISTANCES.some(m=>String(m)===values[0]));
}

export function recordSelection(search:string):{tab:RecordTab;distance:SprintDistance} {
  const params=new URLSearchParams(search);
  const tab=params.get('tab');
  const distance=requestedSprint(search);
  if(params.get('view')==='records' && (tab==='ladder'||tab==='rivals'))return {tab,distance};
  return {tab:tab==='records'||params.get('view')==='records'?'records':'rivals',distance};
}

// Rebuild every link from the selection. Never forward a location, invitation,
// region, private account reference or arbitrary part of the incoming URL.
export function recordPath(tab:RecordTab,distance:SprintDistance) {
  if(!isSprintDistance(distance))return '/leaderboard';
  return '/leaderboard?view=records'+(tab==='records'?'':'&tab='+tab)+'&distance='+distance;
}

export function recordDestinations(tab:RecordTab,distance:SprintDistance) {
  const active=isSprintDistance(distance);
  const target=!active?'/leaderboard':tab==='records'?'/leaderboard?distance='+distance:recordPath(tab,distance);
  return {
    login:'/login?next='+encodeURIComponent(target),
    duel:active?duelMapEntry(distance,true):'/map',
  };
}

// The two guest actions live in the detailed rivals and ladder tabs.
// Only these six complete paths may cross the authentication boundary.
export function isRecordLoginTarget(next:string) {
  return SPRINT_DISTANCES.some(m=>next===recordPath('rivals',m)||next===recordPath('ladder',m));
}
