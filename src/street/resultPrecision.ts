import { formatRaceClock } from '../lib/raceTimeDisplay.ts'

// Pick one precision for the displayed comparison. Exclude exact ties so
// they cannot hide a close third time. Never reorder the history or ranks.
export function closestTimeGap(times:readonly (number|null|undefined)[]){
  const sorted=times.filter((ms):ms is number=>typeof ms==='number'&&ms>0&&Number.isFinite(ms)).sort((a,b)=>a-b)
  let gap=0
  for(let i=1;i<sorted.length;i++){
    const diff=sorted[i]-sorted[i-1]
    if(diff>0&&(!gap||diff<gap))gap=diff
  }
  return gap
}

export function courseTime(ms:number,gap:number){
  if(!(gap>0&&gap<10)||!Number.isFinite(ms)||ms<0)return formatRaceClock(ms)
  // Keep the millisecond digit before rounding across a minute boundary.
  const ticks=Math.round(ms)
  return formatRaceClock(ticks-ticks%10)+String(ticks%10)
}
