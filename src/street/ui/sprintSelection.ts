import { cityMode } from '../city/mode.ts';
import { SPRINT_DISTANCES, type SprintDistance } from '../../lib/sprintDistance.ts';
import { invalidSprintDistance } from '../../lib/sprintNavigation.ts';

export const disciplines = [
  { id: 'solo', name: 'Solo-Sprint' },
  { id: 'ghost', name: 'Ghost Run' },
  { id: 'live', name: 'Sprint-Duell' },
];

// Retain only the non-personal race choices within this tab. The URL wins
// when returning via an explicit distance link, including on shared devices.
export const sprintMenuDistance: SprintDistance = 60;
const selectionKey = 'runnit.home.sprint';
let tabSelection='';

// An obsolete or ambiguous distance also invalidates its associated mode.
// Never carry an old duel setting into a different sprint by default.
function selectionParams(value:string) {
  const params = new URLSearchParams(value);
  return invalidSprintDistance(params) ? new URLSearchParams() : params;
}

export function sprintSelection(search:string, fallback:SprintDistance=100) {
  const params = selectionParams(search);
  let previous = tabSelection;
  try { if (!cityMode) previous = sessionStorage.getItem(selectionKey) ?? previous; }
  catch { /* In-memory choices still work without storage. */ }
  const saved = selectionParams(previous);
  const value = (key: string) => params.get(key) ?? saved.get(key);
  return {
    distance: SPRINT_DISTANCES.find(m => String(m) === value('distance')) ?? fallback,
    mode: disciplines.find(m => m.id === value('mode')) ?? disciplines[0],
  };
}

const listeners=new Set<()=>void>();
export function watchSprint(fn:()=>void) {
  listeners.add(fn);
  return ()=>{listeners.delete(fn)};
}

export function rememberSprint(race:string) {
  tabSelection = race;
  if (!cityMode) {
    try { sessionStorage.setItem(selectionKey,race); }
    catch { /* The choices still work without storage. */ }
  }
  listeners.forEach(fn=>fn());
}
