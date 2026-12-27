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
  const duration=Math.min(gap,800,4.5*gap/first.m)
  if(!(duration>=250))return
  const span=duration===gap?first.m:first.m*(duration/gap)
  const segments=[{ms:start,m:0,duration,span,from:0,to:1}]
  // Only continue when the launch reaches a real fix. Preserve holds,
  // reversals, dense samples and every quarter split (first at 12.5 m).
  if(duration===gap){
    for(let j=i+1;j<points.length;j++){
      const a=points[j-1],b=points[j]
      const dt=b.ms-a.ms,dm=b.m-a.m
      if(!(dt>=250&&dt<=800&&dm>0&&dm<=4.5&&b.m<=12&&b.ms-start<=2500))break
      const prev=segments[segments.length-1]
      const left=prev.span/prev.duration,right=dm/dt
      // A spike or near-stop should not accelerate the neighbouring steps.
      if(!(left>0&&right>0&&right<=3*left&&left<=3*right))break
      // Share one velocity at the fix. Limiting both normalized slopes
      // to [0,2] keeps each Hermite segment monotone without overshoot.
      const speed=Math.min(2*left,2*right,(left*dt+right*prev.duration)/(dt+prev.duration))
      prev.to=speed/left
      segments.push({ms:a.ms,m:a.m,duration:dt,span:dm,from:speed/right,to:1})
    }
  }
  function ease(u:number,from:number,to:number){
    return u*u*(2-u)+u*(1-u)*(from*(1-u)+(1-to)*u)
  }
  const last=segments[segments.length-1]
  return {
    endMs:last.ms+last.duration,
    metersAt(ms:number){
      for(const s of segments){
        if(ms<=s.ms)return
        if(ms<s.ms+s.duration)return s.m+s.span*ease((ms-s.ms)/s.duration,s.from,s.to)
      }
    },
    timeAt(m:number){
      for(const s of segments){
        if(m<=s.m)return
        if(m>=s.m+s.span)continue
        // Only for a manual scrub. One final rounding to the replay clock.
        let lo=0,hi=1
        for(let k=0;k<24;k++){
          const u=(lo+hi)/2
          if(s.m+s.span*ease(u,s.from,s.to)<m)lo=u
          else hi=u
        }
        return Math.round(s.ms+s.duration*(lo+hi)/2)
      }
    },
  }
}
