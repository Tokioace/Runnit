// Local finger game only. Distances are scenery, both lanes have the same
// acceleration curve and duration. No race state, device sensors or scores.
export const ghosts=[
  {name:'Rookie',ms:420},
  {name:'Pro',ms:300},
  {name:'Elite',ms:210},
] as const
export const cutoff=1600

// A new streak can begin after a loss without a new record or a first win.
export function winMargin(lead:number, streak:number, reaction:number, best:number) {
  const margin=lead+' ms vorn'
  if(streak>1)return margin+' · '+streak+'× in Folge'
  return reaction>best?margin+' · '+(reaction-best)+' ms zur Bestzeit':margin
}

// Only City demo times enter this challenge. At the Pro reference latency
// the simulated run reproduces the previous time. Each millisecond gained
// on the tap saves exactly one millisecond at the finish.
const reference=ghosts[1].ms
export function arcadeRematch(seed?:{previous:number;target:number}){
  if(!seed || ![seed.previous,seed.target].every(t=>Number.isSafeInteger(t)&&t>=3000&&t<=60000))return
  const runMs=seed.previous-reference
  const threshold=seed.target-runMs
  if(threshold<=1||threshold>=cutoff)return
  return {runMs,reference,target:seed.target,previous:seed.previous,ghost:{name:'Revanche',ms:threshold}}
}

export function reactionAt(stamp:number,line:number){
  const at=stamp>1e12?stamp-performance.timeOrigin:stamp
  if(!Number.isFinite(at)||!Number.isFinite(line)||at<=line)return 'early'
  const latency=Math.max(1,Math.round(at-line))
  return latency>=cutoff?'late':latency
}
const progress=(t:number)=>t>=1?t:t*(1-(1-t)**5)

// A sprinter is already moving well before the first metre. Truncate
// only the readout, never the distance used to position either runner.
export function demoDistance(metres:number){
  if(metres<=0)return '0 m'
  if(metres<.1)return '< 0,1 m'
  if(metres<10)return (Math.floor(metres*10)/10).toFixed(1).replace('.',',')+' m'
  return Math.floor(metres)+' m'
}

// Exhibition only. At a given marker, the second runner arrives earlier
// by split seconds. Invert that same clock to place them on the track.
const split=(p:number)=>.59*Math.sin(Math.PI*p)-.23*p
export function exhibitionFrame(fraction:number,runMs:number){
  const at=progress(fraction)
  const gap=split(at)
  const hundredths=Math.round(Math.abs(gap)*100)
  let rival=fraction
  // The split slope is small compared with the shortest sprint (6.95s).
  // Fixed-point iteration converges to < 1mm even on the shortest course.
  for(let i=0;i<10;i++)rival=fraction+split(progress(rival))*1000/runMs
  return {
    progress:at,lead:progress(rival)-at,gap,
    label:hundredths===0?'Gleich':(gap>0?'−':'+')+(hundredths/100).toFixed(2).replace('.',',')+' s',
    ahead:hundredths===0?undefined:gap<0,
  }
}

// The side camera compresses large leads so neither runner leaves the
// picture. Between runners interpolate the stripe in that same space.
// Beyond them scroll at the usual 2 m per 41% of the lane width.
export function stadiumPositions(leadM:number,remaining:number){
  const gap=17.5*Math.tanh(leadM/1.7)
  const near=Math.abs(leadM)/2
  const line=remaining-leadM/2
  const offset=Math.abs(line)<near ? line*Math.abs(gap)/near
    : Math.sign(line)*(Math.abs(gap)+(Math.abs(line)-near)*35/1.7)
  return {gap,offset}
}

export function duelFrame(elapsed:number,runMs:number,you:number,ghost:number){
  const u=Math.min(1,Math.max(0,(elapsed-you)/runMs))
  const v=Math.max(0,(elapsed-ghost)/runMs)
  // Only the progress rail stops at the finish. A faster rival continues
  // through the line at terminal velocity in the stadium and in slow motion.
  return {
    progress:progress(u),
    rival:Math.min(1,progress(v)),
    lead:progress(v)-progress(u),
    fraction:u,
    delta:you-ghost,
    result:you===ghost?'draw':you<ghost?'win':'loss',
  } as const
}
