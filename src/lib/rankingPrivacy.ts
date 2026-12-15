import { requestedSprint, type SprintDistance } from './sprintDistance.ts';

export const dnaTabs = [['dna','Runner DNA'],['form','Form'],['history','Verlauf'],['awards','Belohnungen']] as const;
type Tab = typeof dnaTabs[number][0];

export function rankingPrivacy(distance:SprintDistance, tab?:Tab) {
  return '/profile?classic=1&privacy=ranking&distance='+distance+(tab?'&from=dna&tab='+tab:'');
}

// Never replay a supplied return URL or forward selected runners, invites or tokens.
export function privacyReturn(query:URLSearchParams) {
  const distance = requestedSprint(query.toString());
  const tab = dnaTabs.find(([id])=>id===query.get('tab'))?.[0];
  if (query.get('from')==='dna' && tab && ['from','tab','distance'].every(key=>query.getAll(key).length===1)
      && String(distance)===query.get('distance')) {
    return {href:'/dna?distance='+distance+'&tab='+tab, label:'Zur Runner DNA · '+distance+' m'};
  }
  return {href:'/leaderboard?distance='+distance, label:'Zur Rangliste · '+distance+' m'};
}
