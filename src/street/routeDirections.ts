type Pixel = {x:number,y:number}
type Box = {left:number,right:number,top:number,bottom:number}

// Work only on the chosen, projected polyline. Neither the camera bearing
// nor the order of the draggable stops supplies a direction.
export function routeDirections(line:Pixel[],width:number,height:number,reserved:Box[]) {
  const arrows:(Pixel & {angle:number})[]=[]
  const segments=[]
  let length=0
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],dx=b.x-a.x,dy=b.y-a.y
    const d=Math.hypot(dx,dy)
    if(!Number.isFinite(d))return arrows
    if(!d)continue
    segments.push({a,dx:dx/d,dy:dy/d,start:length,end:length+d})
    length+=d
  }
  if(length<72)return arrows
  const slots:(Pixel & {at:number,score:number})[]=[]
  for(const {a,dx,dy,start,end} of segments){
    // Clip sampling to the visible part, even at maximum zoom.
    let low=Math.max(0,28-start),high=Math.min(end-start,length-28-start)
    for(const [p,v,size] of [[a.x,dx,width],[a.y,dy,height]]){
      if(!v){if(p<14||p>size-14)high=-1;continue}
      const t=(14-p)/v,u=(size-14-p)/v
      low=Math.max(low,Math.min(t,u))
      high=Math.min(high,Math.max(t,u))
    }
    if(low>high)continue
    const n=Math.min(64,Math.floor((high-low)/10))
    for(let i=0;i<=n;i++){
      const d=(low+high)/2+(i-n/2)*10
      const x=a.x+dx*d,y=a.y+dy*d
      if(reserved.some(box=>x>box.left-11 && x<box.right+11 && y>box.top-11 && y<box.bottom+11))continue
      slots.push({x,y,at:start+d,score:Math.hypot(x-width/2,y-height/2)+Math.abs((low+high)/2-d)*.5})
    }
  }
  function sample(at:number){
    const s=segments.find(s=>s.end>=at)!
    return {x:s.a.x+s.dx*(at-s.start),y:s.a.y+s.dy*(at-s.start)}
  }
  // Keep the glyph on a straight stretch. Skip crossroads, hairpins and
  // retraced sections where a single arrow could indicate the wrong leg.
  const limit=Math.min(3,Math.max(1,Math.floor(length/125)))
  for(const {x,y,at} of slots.sort((a,b)=>a.score-b.score).slice(0,128)){
    if(arrows.some(p=>Math.hypot(x-p.x,y-p.y)<112))continue
    const a=sample(at-9),b=sample(at+9)
    if(Math.hypot(b.x-a.x,b.y-a.y)<17.4)continue
    if(segments.some(s=>{
      const px=x-s.a.x,py=y-s.a.y
      const d=Math.max(0,Math.min(s.end-s.start,px*s.dx+py*s.dy))
      return Math.abs(s.start+d-at)>18 && Math.hypot(px-d*s.dx,py-d*s.dy)<12
    }))continue
    arrows.push({x,y,angle:Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI})
    if(arrows.length===limit)break
  }
  return arrows
}
