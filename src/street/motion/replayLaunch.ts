import type { Progress } from '../geometry.ts'

// Display only. A sparse trace otherwise goes from a stationary set pose
// straight to the mean speed of the entire first sample interval.
export function replayLaunch(points:readonly Progress[]){
  if(points.length<3||points[0].ms!==0||points[0].m!==0)return
  let i=1
  while(i<points.length&&points[i].m===0){
    if(points[i].ms<=points[i-1].ms)return
    i++
  }
  if(i>=points.length-1)return
  const start=points[i-1].ms,first=points[i]
  const gap=first.ms-start
  if(!(first.m>0&&gap>0))return
  // Stop before the next sample or any split. Dense observations already
  // describe the launch. Never apply this to later returns to zero.
  const duration=Math.min(gap,800,4.5*gap/first.m)
  if(!(duration>=250))return
  const span=first.m*duration/gap
  // Zero initial speed, monotone, joins the linear trace at unit slope.
  const ease=(u:number)=>u*u*(2-u)
  return {
    metersAt(ms:number){
      if(ms<=start||ms>=start+duration)return
      return span*ease((ms-start)/duration)
    },
    timeAt(m:number){
      if(m<=0||m>=span)return
      // Only for a manual scrub. One final rounding to the replay clock.
      let lo=0,hi=1
      for(let k=0;k<24;k++){
        const u=(lo+hi)/2
        if(span*ease(u)<m)lo=u
        else hi=u
      }
      return Math.round(start+duration*(lo+hi)/2)
    },
  }
}
