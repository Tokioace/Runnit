import { RECORDED_DISTANCES, SPRINT_DISTANCES, duelMapEntry, type RecordedDistance } from './sprintDistance.ts';

export type RecordTab = 'rivals' | 'ladder' | 'records';

export function recordSelection(search:string):{tab:RecordTab;distance:RecordedDistance} {
  const params=new URLSearchParams(search);
  const tab=params.get('tab');
  const distance=RECORDED_DISTANCES.find(m=>String(m)===params.get('distance')) ?? 50;
  if(params.get('view')==='records' && (tab==='ladder'||tab==='rivals'))return {tab,distance};
  return {tab:tab==='records'||params.get('view')==='records'||distance===75?'records':'rivals',distance};
}

// Rebuild every link from the selection. Never forward a location, invitation,
// region, private account reference or arbitrary part of the incoming URL.
export function recordPath(tab:RecordTab,distance:RecordedDistance) {
  return '/leaderboard?view=records'+(tab==='records'?'':'&tab='+tab)+'&distance='+distance;
}

export function recordDestinations(tab:RecordTab,distance:RecordedDistance) {
  const archived=distance===75;
  const target=archived?'/leaderboard':tab==='records'?'/leaderboard?distance='+distance:recordPath(tab,distance);
  return {
    login:'/login?next='+encodeURIComponent(target),
    duel:archived?'/map':duelMapEntry(distance,true),
  };
}

// The two guest actions live in the detailed rivals and ladder tabs.
// Only these six complete paths may cross the authentication boundary.
export function isRecordLoginTarget(next:string) {
  return SPRINT_DISTANCES.some(m=>next===recordPath('rivals',m)||next===recordPath('ladder',m));
}
