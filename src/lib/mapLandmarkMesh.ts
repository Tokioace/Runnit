// Local coordinates are in metres, with +Y south. One triangle uses the
// existing 20-float instance layout, so all civic models share a draw call.
export type Vertex=readonly [number,number,number]
export type LandmarkFrame={
  x:number;y:number;width:number;depth:number;height:number;seed:number;angle:number
}
export type LandmarkMesh=Pick<LandmarkFrame,'width'|'depth'|'height'|'seed'> & {
  tri(a:Vertex,b:Vertex,c:Vertex,color:number,glow?:number):void
  quad(a:Vertex,b:Vertex,c:Vertex,d:Vertex,color:number,glow?:number):void
  box(x:number,y:number,z:number,w:number,d:number,h:number,color:number,glow?:number):void
  frustum(x:number,y:number,z:number,rx:number,ry:number,topRx:number,topRy:number,h:number,
    color:number,glow?:number,segments?:number):void
}

export function landmarkMesh(frame:LandmarkFrame,out:number[],base?:(x:number,y:number,z:number)=>number):LandmarkMesh {
  const {x,y,width,depth,height,seed,angle}=frame
  const cos=Math.cos(angle),sin=Math.sin(angle)
  const ground=base?.(x,y,0)??0
  const vertex=([a,b,z]:Vertex)=>{
    const u=x+a*cos-b*sin,v=y+b*cos+a*sin
    out.push(u,v,z,base?.(u,v,z)??0)
  }
  const tri:LandmarkMesh['tri']=(a,b,c,color,glow=0)=>{
    out.push(x,y,height,glow)
    vertex(a);vertex(b);vertex(c)
    out.push((color>>>16&255)/255,(color>>>8&255)/255,(color&255)/255,ground)
  }
  const quad:LandmarkMesh['quad']=(a,b,c,d,color,glow)=>{
    tri(a,b,c,color,glow);tri(a,c,d,color,glow)
  }
  const box:LandmarkMesh['box']=(x,y,z,w,d,h,color,glow)=>{
    const l=x-w/2,r=x+w/2,n=y-d/2,s=y+d/2,t=z+h
    quad([l,n,t],[r,n,t],[r,s,t],[l,s,t],color,glow)
    if(h===0)return
    quad([l,n,z],[r,n,z],[r,n,t],[l,n,t],color,glow)
    quad([r,n,z],[r,s,z],[r,s,t],[r,n,t],color,glow)
    quad([r,s,z],[l,s,z],[l,s,t],[r,s,t],color,glow)
    quad([l,s,z],[l,n,z],[l,n,t],[l,s,t],color,glow)
    if(z>0)quad([l,n,z],[r,n,z],[r,s,z],[l,s,z],color,glow)
  }
  const frustum:LandmarkMesh['frustum']=(x,y,z,rx,ry,topRx,topRy,h,color,glow,segments=12)=>{
    let a:Vertex=[x+rx,y,z],b:Vertex=[x+topRx,y,z+h]
    for(let i=1;i<=segments;i++){
      const t=2*Math.PI*i/segments
      const u=Math.cos(t),v=Math.sin(t)
      const c:Vertex=[x+rx*u,y+ry*v,z],d:Vertex=[x+topRx*u,y+topRy*v,z+h]
      if(rx||ry)tri(a,c,b,color,glow)
      if(topRx||topRy){
        tri(c,d,b,color,glow)
        tri([x,y,z+h],b,d,color,glow)
      }
      a=c;b=d
    }
  }
  return {width,depth,height,seed,tri,quad,box,frustum}
}
