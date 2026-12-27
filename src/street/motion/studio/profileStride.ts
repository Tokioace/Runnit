import type { Model, SideAnchors } from './mesh.ts';
import { teamStride, teamPaletteSize, rigs, type Q, type V, ease, mix, add, sub, side,
  mul, axis, rotate, hinge, soleDepth, legAngles, laneMatrix } from './teamStride.ts';

const metres=([x,y,z]:V):V=>[.01*x,.01*y,.01*z];
const inverse=([x,y,z,w]:Q):Q=>[-x,-y,-z,w];
const length=(a:V,b:V)=>Math.hypot(...sub(b,a));
const radians=Math.PI/180;

// The sole rolls about X after undoing the Studio shoe's toe-out angle.
// Keep just the convex outline in the YZ plane, once per shoe.
function sole(vertices:Float32Array,part:SideAnchors,turn:number){
  const points:number[][]=[];
  const c=Math.cos(turn),s=Math.sin(turn);
  const [x,y,z]=part.ankle;
  for(let i=part.shoe*12;i<part.end*12;i+=12){
    points.push([.01*((vertices[i+2]-z)*c+(vertices[i]-x)*s),.01*(vertices[i+1]-y)]);
  }
  points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const hull:number[][]=[];
  for(let direction=0;direction<2;direction++){
    const start=hull.length;
    for(const p of points){
      while(hull.length>=start+2){
        const a=hull[hull.length-2],b=hull[hull.length-1];
        if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break;
        hull.pop();
      }
      hull.push(p);
    }
    hull.pop();
    points.reverse();
  }
  return (cos:number,sin:number)=>{
    let depth=-Infinity;
    for(const [z,y] of hull)depth=Math.max(depth,z*sin-y*cos);
    return depth;
  };
}

// The Studio vertices are in centimetres. The shader converts their
// positions to metres before applying this 25-joint dual quaternion palette.
// Sides come from construction ranges, never from the sign of a bent limb.
export function profileBinding(model:Model,sides:SideAnchors[],id:0|1){
  const v=model.vertices;
  const weights=new Uint8Array(v.length/4);
  const r=rigs[id];
  const source=new Float32Array(teamPaletteSize);
  const hip:V=[0,0,0],neck:V=[-.0123,1.5413,.0246];
  let kneeDepth=0;
  for(const part of sides)for(let k=0;k<3;k++)hip[k]+=.005*part.hip[k];
  const bind=(i:number,a:number,b=a,t=0)=>{
    weights[3*i]=a;weights[3*i+1]=b;weights[3*i+2]=Math.round(t*255);
  };
  for(let i=0;i<sides[0].arm;i++){
    const y=v[i*12+1],tag=v[i*12+11];
    if(Math.floor(tag/16)===2){
      // Hair below the nape follows the tail joint, never a sleeve.
      if(tag%16===7&&v[i*12+2]<-6)bind(i,1,2,ease(161,147,y));
      else bind(i,1);
    }else bind(i,0,1,ease(149,159,y));
  }
  const parts=sides.map(part=>{
    const {sign:s}=part;
    const j=s>0?3:8,palm=s>0?13:19;
    const shoulder=metres(part.shoulder),elbow=metres(part.elbow),wrist=metres(part.wrist);
    const start=metres(part.hip),knee=metres(part.knee),ankle=metres(part.ankle);
    const turn=s*(s>0?.36:.41);
    const depth=sole(v,part,turn);
    const hand:number[]=[];
    for(let i=part.arm;i<part.leg;i++){
      const y=v[12*i+1]*.01;
      if(y>shoulder[1]-.065)bind(i,0,j+3,ease(shoulder[1]+.057,shoulder[1]-.065,y));
      else if(y>wrist[1]+.044)bind(i,j+3,j+4,ease(elbow[1]+.056,elbow[1]-.053,y));
      else{
        bind(i,j+4,palm,ease(wrist[1]+.044,wrist[1]-.013,y));
        hand.push(v[12*i]*.01-wrist[0],y-wrist[1],v[12*i+2]*.01-wrist[2]);
      }
    }
    for(let i=part.leg;i<part.end;i++){
      const y=v[12*i+1]*.01;
      if(s<0&&Math.abs(y-knee[1])<.035)kneeDepth=Math.max(kneeDepth,v[12*i+2]*.01-knee[2]);
      if(i>=part.shoe)bind(i,j+2);
      else if(y<ankle[1]+.09)bind(i,j+1,j+2,ease(ankle[1]+.09,ankle[1]+.013,y));
      else if(y<knee[1]+.1)bind(i,j,j+1,ease(knee[1]+.085,knee[1]-.083,y));
      else{
        const seam=ease(.86,.72,y);
        const spread=Math.min(1,Math.abs(v[12*i]*.01-hip[0])/.095);
        bind(i,0,j,ease(.973,.76,y)*mix(spread,1,seam));
      }
    }
    // A Creator arm can already be folded at the elbow or resting on
    // the hip. Cancel its own rest angles, not those of the team model.
    const adapt=(a:V,b:V,u:V,w:V)=>mul(inverse(hinge(side(u,s),side(w,s),0,0)),hinge(a,b,0,0));
    const armFix=adapt(shoulder,elbow,r.shoulder,r.elbow);
    const foreFix=adapt(elbow,wrist,r.elbow,r.wrist);
    return {s,j,palm,start,knee,ankle,shoulder,elbow,wrist,hand,depth,turn,armFix,foreFix,
      upper:length(start,knee),lower:length(knee,ankle),thigh:hinge(start,knee,0,0),calf:hinge(knee,ankle,0,0)};
  });
  const scale=(parts[0].upper+parts[0].lower+parts[1].upper+parts[1].lower)/
    (2*(length(r.hip,r.knee)+length(r.knee,r.ankle)));
  function rotation(j:number):Q{
    const i=j*8;
    return [source[i],source[i+1],source[i+2],source[i+3]];
  }
  function placed(j:number,p:V):V{
    const i=8*j+4,q=rotation(j);
    const d=mul([source[i],source[i+1],source[i+2],source[i+3]],inverse(q));
    return add(rotate(q,p),[2*d[0],2*d[1],2*d[2]]);
  }
  function pose(meters:number,total:number,palette:Float32Array,ready=1){
    const frame=teamStride(id,meters,total,source,ready);
    function set(j:number,q:Q,pivot:V,target:V){
      const d=sub(target,rotate(q,pivot));
      palette.set(q,j*8);
      palette.set(mul([.5*d[0],.5*d[1],.5*d[2],0],q),j*8+4);
    }
    const root=placed(0,[0,r.hip[1],r.hip[2]]);
    // In the crouch the rear knee faces the track. A loose cargo panel
    // needs more room than tights. Lift through the knees, not the feet.
    const kneeling=Math.max(0,kneeDepth-.071)*(1-ease(.06,.46,ready))*(1-ease(0,.12,meters));
    // Preserve the race's support and flight intervals. A grounded shoe
    // follows its team counterpart along Z, but uses its own sole depth.
    const feet=parts.map(p=>{
      const {j,s,upper,lower}=p;
      const start=placed(j,side(r.hip,s)),bend=placed(j+1,side(r.knee,s)),end=placed(j+2,side(r.ankle,s));
      const foot=mul(rotation(j+2),axis(1,s*r.turn));
      const angle=2*Math.atan2(foot[0],foot[3]),c=Math.cos(angle),sn=Math.sin(angle);
      const depth=p.depth(c,sn),clearance=frame.rise+end[1]-soleDepth(id,c,sn);
      const leg=sub(bend,start),shin=sub(end,bend);
      const a=Math.asin(leg[0]/upper),b=Math.asin(shin[0]/lower);
      const u=Math.sqrt(upper*upper-leg[0]**2),w=Math.sqrt(lower*lower-shin[0]**2);
      const load=1-ease(.015,.165,clearance);
      const angles=legAngles(start[2]-end[2],frame.rise*scale+kneeling-depth-clearance,u,w,.012);
      const pitch=mix(Math.atan2(-leg[2],-leg[1]),angles.pitch*radians,load);
      const slope=mix(Math.atan2(-shin[2],-shin[1]),angles.shin*radians,load);
      const thigh=mul(mul(axis(0,pitch),axis(2,a)),p.thigh);
      const calf=mul(mul(axis(0,slope),axis(2,b)),p.calf);
      const knee=add(start,rotate(thigh,sub(p.knee,p.start)));
      const ankle=add(knee,rotate(calf,sub(p.ankle,p.knee)));
      set(j,thigh,p.start,start);
      set(j+1,calf,p.knee,knee);
      set(j+2,mul(foot,axis(1,-p.turn)),p.ankle,ankle);
      return {ankle,c,sn,ground:depth-ankle[1],clearance};
    });
    const rise=Math.max(...feet.map(f=>f.ground))+Math.max(0,Math.min(...feet.map(f=>f.clearance)));
    let trunk=rotation(0);
    const brace=1-ease(.016,.13,meters);
    const arms=parts.map(p=>{
      const arm=mul(rotation(p.j+3),p.armFix),fore=mul(rotation(p.j+4),p.foreFix);
      const palm=mul(rotation(p.palm),p.foreFix);
      const first=rotate(arm,sub(p.elbow,p.shoulder)),last=rotate(fore,sub(p.wrist,p.elbow));
      let pad=0;
      if(brace){
        // Lowest point of the actual glove in its current orientation.
        const [x,y,z,w]=palm;
        const a=2*(x*y+w*z),b=1-2*(x*x+z*z),c=2*(y*z-w*x);
        for(let i=0;i<p.hand.length;i+=3)
          pad=Math.min(pad,a*p.hand[i]+b*p.hand[i+1]+c*p.hand[i+2]);
      }
      return {p,arm,fore,palm,first,last,reach:-first[1]-last[1]-pad};
    });
    const socket=(p:typeof parts[number])=>add(root,rotate(trunk,sub(p.shoulder,hip)));
    if(brace){
      // Pitch and roll the torso about its hips until both gloves touch.
      // A small rotation changes socket height by -Z*pitch + X*roll.
      // Solve both constraints together instead of pulling on either arm.
      for(let i=0;i<3;i++){
        const [a,b]=arms;
        const [x,y,z]=sub(socket(a.p),root),[u,v,w]=sub(socket(b.p),root);
        const da=a.reach-rise-y,db=b.reach-rise-v,det=z*u-w*x;
        if(Math.abs(det)<.001)break;
        const pitch=Math.max(-.32,Math.min(.32,(x*db-u*da)/det));
        const roll=Math.max(-.15,Math.min(.15,(z*db-w*da)/det));
        const weight=i===0?brace:brace**4;
        trunk=mul(mul(axis(0,pitch*weight),axis(2,roll*weight)),trunk);
      }
    }
    set(0,trunk,hip,root);
    // Undo the idle portrait yaw so the gaze follows the lane.
    const nod=mul(rotation(1),axis(1,-.212)),head=add(root,rotate(trunk,sub(neck,hip)));
    set(1,nod,neck,head);
    const tie:V=[0,1.69,-.13];
    set(2,rotation(2),tie,add(head,rotate(nod,sub(tie,neck))));
    for(const {p,arm,fore,palm,first,last,reach} of arms){
      const shoulder=socket(p);
      if(brace)shoulder[1]=Math.max(shoulder[1],reach-rise);
      const joint=add(shoulder,first),wrist=add(joint,last);
      set(p.j+3,arm,p.shoulder,shoulder);
      set(p.j+4,fore,p.elbow,joint);
      set(p.palm,palm,p.wrist,wrist);
      for(let i=1;i<6;i++)palette.copyWithin(8*(p.palm+i),8*p.palm,8*p.palm+8);
    }
    const {yaw,distance,lead}=frame,c=Math.cos(yaw),s=Math.sin(yaw);
    const center=.966,height=2.29;
    function project(x:number,z:number){
      const scale=1/(height*(1-(c*(z-lead)-s*x)/distance));
      return {x:(c*x+s*(z-lead))*scale,y:center*scale,scale};
    }
    for(const f of feet){
      const point=project(f.ankle[0],f.ankle[2]+(.054+.1*ease(0,.78,f.sn))*f.c-.097*f.sn);
      const air=ease(0,.28,rise-f.ground);
      frame.shadows[f===feet[0]?2:1]={...point,angle:-.18*c,width:(.12+.19*Math.abs(f.c)+.11*air)*point.scale,
        height:(.07+.09*air)*point.scale,opacity:.94-.87*air};
    }
    const body=project(root[0],-.04);
    frame.shadows[0]={...body,angle:0,width:1.13*body.scale,height:.186*body.scale,opacity:.56};
    return {...frame,rise,height,center:center-rise,marks:laneMatrix(meters,lead,center,height,distance,c,s)};
  }
  return {weights,pose};
}
