import { SPRINT_DISTANCES, type SprintDistance } from '../../lib/sprintDistance';

export const disciplines = [
  { id: 'solo', name: 'Solo-Sprint' },
  { id: 'ghost', name: 'Ghost Run' },
  { id: 'live', name: 'Sprint-Duell' },
];

// Retain only the non-personal race choices within this tab. The URL wins
// when returning via an explicit distance link, including on shared devices.
const selectionKey = 'runnit.home.sprint';
export function sprintSelection(search:string, fallback:SprintDistance=100) {
  const params = new URLSearchParams(search);
  let saved = new URLSearchParams();
  try { saved = new URLSearchParams(sessionStorage.getItem(selectionKey) ?? ''); }
  catch { /* Session storage may be disabled. */ }
  const value = (key: string) => params.get(key) ?? saved.get(key);
  return {
    distance: SPRINT_DISTANCES.find(m => String(m) === value('distance')) ?? fallback,
    mode: disciplines.find(m => m.id === value('mode')) ?? disciplines[0],
  };
}

export function rememberSprint(race:string) {
  try { sessionStorage.setItem(selectionKey,race); }
  catch { /* The choices still work without storage. */ }
}
