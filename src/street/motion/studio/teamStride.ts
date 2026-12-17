import {filmPose} from '../introPose.ts';

// RCB2 bind landmarks in metres. X across the shoulders, +Z down the lane.
// The two bodies have different limb lengths and foot turnout.
type V=[number,number,number];
type Q=[number,number,number,number];
type Rig={hip:V;knee:V;ankle:V;turn:number;shoulder:V;elbow:V;wrist:V;neck:V};
const rigs:Rig[]=[
  {hip:[.093,.838,.006],knee:[.132,.448,-.007],ankle:[.1736,.069,-.0533],turn:.334,
   shoulder:[.211,1.321,-.012],elbow:[.256,1.032,-.011],wrist:[.274,.841,.069],neck:[0,1.421,.012]},
  {hip:[.094,.833,.009],knee:[.105,.438,-.003],ankle:[.1224,.077,-.038],turn:.195,
   shoulder:[.176,1.286,-.007],elbow:[.211,1.035,-.033],wrist:[.231,.849,.023],neck:[0,1.398,.021]},
];
function ease(a:number,b:number,x:number){
  const u=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return u*u*(3-2*u);
}

// Precompute once on upload. Two joint indices plus a blend weight per vertex.
// Slots 0–2 are the trunk, head and braid, then five joints per side.
export function teamWeights(vertices:Uint8Array,id:0|1){
  const view=new DataView(vertices.buffer,vertices.byteOffset,vertices.byteLength);
  const out=new Uint8Array(vertices.length/14*3);
  const r=rigs[id];
  let k=0;
  function bind(a:number,b=a,t=0){
    out[k++]=a;out[k++]=b;out[k++]=Math.round(255*t);
  }
  for(let i=0;i<vertices.length;i+=14){
    const px=view.getInt16(i,true)/14500,x=Math.abs(px),y=view.getInt16(i+2,true)/14500;
    const tag=vertices[i+12];
    // The inside seams cross the centre plane by up to 5 mm. Their
    // inward normals still identify the leg that owns each panel.
    const positive=tag===2&&x<.007&&y<.741?view.getInt8(i+6)<0:px>=0;
    const base=positive?3:8;
    if(tag>=4){
      if(tag===5&&id)bind(1,2,ease(1.48,1.31,y));
      else bind(1);
    }else if(tag===3){
      bind(base+1,base+2,ease(.175,.097,y));
    }else if(tag===1&&x>(id?.212:.238)&&y<.85){
      bind(base+4);
    }else if(y<.94&&!(tag===1&&y>.79)){
      if(y<.57)bind(base,base+1,ease(r.knee[1]+.085,r.knee[1]-.072,y));
      else {
        const seam=ease(.77,.655,y);
        bind(0,base,ease(.935,.716,y)*(seam+(1-seam)*Math.min(1,x/.098)));
      }
    }else if(tag===1&&x>.13){
      bind(base+3,base+4,ease(r.elbow[1]+.067,r.elbow[1]-.065,y));
    }else if(tag===2&&y>(id?1.115:1.174)){
      const offset=x-r.shoulder[0]+.039-.04*(r.shoulder[1]-y);
      bind(0,base+3,ease(-.052,.075,offset)*ease(id?1.115:1.174,id?1.168:1.238,y)*(1-ease(r.shoulder[1]+.027,r.shoulder[1]+.126,y)));
    }else bind(0,1,ease(r.neck[1]-.042,r.neck[1]+.044,y));
  }
  return out;
}

const rad=Math.PI/180;
const sub=(a:V,b:V):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a:V,b:V):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const side=(p:V,s:number):V=>[s*p[0],p[1],p[2]];
function mul([x,y,z,w]:Q,[a,b,c,d]:Q):Q{
  return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c];
}
function axis(i:number,t:number):Q{
  const q:Q=[0,0,0,Math.cos(t/2)];
  q[i]=Math.sin(t/2);
  return q;
}
function rotate(q:Q,p:V):V{
  const [x,y,z]=mul(mul(q,[...p,0]),[-q[0],-q[1],-q[2],q[3]]);
  return [x,y,z];
}

// Match the local long axis to the shared sprint cycle without stretching.
function hinge(a:V,b:V,pitch:number,roll:number){
  const [x,y,z]=sub(b,a);
  const undo=mul(axis(0,Math.atan2(z,Math.hypot(x,y))),axis(2,-Math.atan2(x,-y)));
  return mul(mul(axis(0,pitch*rad),axis(2,roll)),undo);
}

export function teamStride(id:0|1,meters:number,total:number,palette:Float32Array,ready=1){
  const r=rigs[id];
  // The optional lead-in ends at set. Key push and acceleration to distance
  // so slowing, pausing and seeking never move an athlete off their trace.
  const setPose=ease(.06,.68,ready),drive=ease(0,.78,meters);
  const run=ease(.47,1.46,meters),free=ease(0,.48,meters);
  const launch=1/(1+meters*.125)*(1-ease(12,32,meters));
  const phase=.34+(meters-.76)/3.8+.39*(1-Math.exp((.76-meters)/3));
  const p=filmPose(phase,0,0);
  const twist=(p.near.shoulder-p.far.shoulder)*.0015*free;
  const hip:V=[0,r.hip[1],r.hip[2]];
  const root:V=[free*.012*Math.sin(phase*Math.PI*2),0,0];
  const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
  function action(s:number,a:typeof p.near,j:number){
    const pose=(low:number,set:number,push:number,cycle:number)=>
      mix(mix(mix(low,set,setPose),push,drive),cycle,run);
    const near=s===1;
    const pitch=near?pose(-67,-43,37,a.hip):pose(7,8,-79,a.hip);
    const shin=near?pose(id?73.7:75.7,48,54,a.knee):pose(116,id?69.7:68.9,31,a.knee)-1.9*Math.sin(setPose*Math.PI);
    const foot=near?pose(36,46,74,a.foot):pose(85,70,25,a.foot);
    const arm=near?pose(-5,-1,-38,a.shoulder):pose(-5,-1,100,a.shoulder);
    const forearm=near?pose(-8,-4,-132,a.elbow):pose(-8,-4,0,a.elbow);
    const hip=side(r.hip,s),knee=side(r.knee,s),ankle=side(r.ankle,s);
    const start:V=[root[0]+hip[0],0,s*.14*twist];
    const thigh=hinge(hip,knee,pitch,-s*.058*free);
    const calf=hinge(knee,ankle,shin,s*(-.078+.2*ease(38,107,shin))*free);
    const joint=add(start,rotate(thigh,sub(knee,hip)));
    const end=add(joint,rotate(calf,sub(ankle,knee)));
    set(j,thigh,hip,start);
    set(j+1,calf,knee,joint);
    const angle=foot*rad,c=Math.cos(angle),sn=Math.sin(angle);
    set(j+2,mul(axis(0,angle),axis(1,-s*r.turn)),ankle,end);
    // Convex support points of the soles in shoes.py, heel to toe.
    const z=sn*(id?.954:1);
    const y=end[1]-Math.max(-.048*z+.0963*c,-.035*z+.0971*c,.156*z+.097*c,
      .175*z+.0948*c,.19*z+.091*c,.202*z+.0869*c,.21*z+.0821*c,.212*z+.037*c);
    return {end,c,sn,y,s,arm,forearm,j};
  }
  const near=action(1,p.near,3),far=action(-1,p.far,8);
  // Release the first toe before the lead foot lands. Otherwise the
  // pelvis follows the tucked leg down during the first flight.
  const flight=mix((id?.82:.84)*ease(.02,.39,meters),(376-p.y)*(id?.00442:.00453),ease(.9,1.55,meters));
  const rise=Math.max(-near.y,-far.y,flight);
  const reach=id?mix(.593,.597,setPose):mix(.653,.655,setPose);
  const support=Math.acos(Math.max(-1,Math.min(1,(reach-rise)/(r.shoulder[1]-hip[1]))));
  const lean=mix(support,(p.tilt-5+launch*36)*rad,drive);
  const trunk=mul(axis(1,twist),mul(axis(0,lean),axis(2,.037*Math.cos(phase*Math.PI*2)*free)));
  const track=(v:V)=>add(root,rotate(trunk,sub(v,hip)));
  const head=track(r.neck);
  const nod=axis(0,mix(57,p.nod-10+launch*21,drive)*rad);
  // Dual quaternion palette. Applying the same rotation to the surface
  // normals preserves the ink boundary at the elbows and bent knees.
  function set(j:number,q:Q,pivot:V,target:V){
    const d=sub(target,rotate(q,pivot));
    palette.set(q,j*8);
    palette.set(mul([d[0]*.5,d[1]*.5,d[2]*.5,0],q),j*8+4);
  }
  set(0,trunk,hip,root);
  set(1,nod,r.neck,head);
  const tie:V=[0,1.57,-.19];
  set(2,axis(0,mix(.92,.32+.1*Math.sin(phase*Math.PI*4),drive)),tie,add(head,rotate(nod,sub(tie,r.neck))));
  for(const {s,j,arm,forearm} of [near,far]){
    const shoulder=side(r.shoulder,s),elbow=side(r.elbow,s),wrist=side(r.wrist,s);
    const socket=track(shoulder);
    const upper=hinge(shoulder,elbow,arm,.12*s);
    const lower=hinge(elbow,wrist,forearm,-s*(.035+.31*ease(-35,-116,forearm)));
    set(j+3,upper,shoulder,socket);
    set(j+4,lower,elbow,add(socket,rotate(upper,sub(elbow,shoulder))));
  }
  const yaw=1.04+.14*(1-drive)+.72*ease(.15,1,meters/total);
  const height=2.08,distance=4.8,center=.89,lead=.08+.154*launch-.046*(1-drive);
  const c=Math.cos(yaw),s=Math.sin(yaw);
  function project(x:number,z:number){
    const scale=1/(height*(1-(c*(z-lead)-s*x)/distance));
    return {x:(c*x+s*(z-lead))*scale,y:center*scale,scale};
  }
  function foot({end,c,sn,y}:typeof near){
    const air=ease(0,.28,y+rise);
    const point=project(end[0],end[2]+(.054+.1*ease(0,.78,sn))*c-.097*sn);
    return {...point,angle:-.18*Math.cos(yaw),width:(.12+.19*Math.abs(c)+.11*air)*point.scale,
      height:(.07+.09*air)*point.scale,opacity:.94-.87*air};
  }
  const body=project(root[0],-.04);
  return {yaw,height,distance,center:center-rise,lead,shadows:[
    {...body,angle:0,width:1.13*body.scale,height:.186*body.scale,opacity:.56},foot(near),foot(far)
  ]};
}
