// Local finger game only. Distances are scenery, both lanes have the same
// acceleration curve and duration. No race state, device sensors or scores.
export const ghosts=[
  {name:'Rookie',ms:420},
  {name:'Pro',ms:300},
  {name:'Elite',ms:210},
] as const
export const cutoff=1600
export function reactionAt(stamp:number,line:number){
  const at=stamp>1e12?stamp-performance.timeOrigin:stamp
  if(!Number.isFinite(at)||!Number.isFinite(line)||at<=line)return 'early'
  const latency=Math.max(1,Math.round(at-line))
  return latency>=cutoff?'late':latency
}
export function duelFrame(elapsed:number,runMs:number,you:number,ghost:number){
  const u=Math.min(1,Math.max(0,(elapsed-you)/runMs))
  const v=Math.max(0,(elapsed-ghost)/runMs)
  // Only the progress rail stops at the finish. A faster rival continues
  // through the line at terminal velocity in the stadium and in slow motion.
  const progress=(t:number)=>t>=1?t:t*(1-(1-t)**5)
  return {
    progress:progress(u),
    rival:Math.min(1,progress(v)),
    lead:progress(v)-progress(u),
    fraction:u,
    delta:you-ghost,
    result:you===ghost?'draw':you<ghost?'win':'loss',
  } as const
}
