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

// Two joint indices plus a blend weight per vertex.
// The 13 body joints are followed by a palm and five digits per side.
export const teamPaletteSize=25*8;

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
    }else if(tag===1&&x>(id?.212:.238)&&y<.87){
      const palm=positive?13:19;
      const z=view.getInt16(i+4,true)/14500;
      // Follow the diagonal gaps between digits back to the knuckles.
      // The thumb joins higher up, clear of the wrist blend.
      const fork=id?.756:.742;
      if(y<fork){
        const across=z+.40*(y-fork);
        const digit=across<(id?.036:.079)?1:across<(id?.059:.105)?2:across<(id?.089:.134)?3:4;
        bind(palm,palm+digit,ease(fork,fork-.017,y));
      }else{
        // Extend the wrist blend toward the base of Zoe’s thumb.
        const along=z+.32*(y-.818);
        const wrist=id?.83+.013*ease(.058,.085,z):.83;
        const thumb=id
          ? ease(.06,.10,along)*ease(.756,.788,y)*ease(wrist,.817,y)*ease(.255,.237,x)
          : ease(.302,.272,x)*ease(.102,.162,z)*ease(fork,fork+.032,y)*ease(.83,.802,y);
        if(thumb>0)bind(palm,palm+5,thumb);
        else bind(base+4,palm,ease(.87,wrist,y));
      }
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

// The support file follows the hand and lower forearm vertices in RCB2
// order. Pack it once per GL upload. At the hip the same signed byte can
// hold a fold mask without adding an attribute or changing hand offsets.
export function teamBindings(vertices:Uint8Array,id:0|1,support:Uint8Array,run:Uint8Array){
  const joints=teamWeights(vertices,id);
  const view=new DataView(vertices.buffer,vertices.byteOffset,vertices.byteLength);
  const out=new Uint8Array(joints.length*5);
  let cursor=0;
  for(let i=0,k=0;i<vertices.length;i+=14,k+=3){
    const a=joints[k],b=joints[k+1],offset=k*5;
    out[offset]=a;out[offset+1]=b;out[offset+2]=joints[k+2];
    if(a===7||a>=12||((b===7||b===12)&&view.getInt16(i+2,true)<.93*14500)){
      out.set(support.subarray(cursor,cursor+6),offset+3);
      out.set(run.subarray(cursor,cursor+6),offset+9);
      cursor+=6;
    }else if(a===0&&(b===3||b===8)){
      const x=Math.abs(view.getInt16(i,true))/14500;
      const y=view.getInt16(i+2,true)/14500,z=view.getInt16(i+4,true)/14500;
      // Use the same falloff for the hem and the skin immediately under
      // it to avoid clipping. The knee, waistband and centre seam stay put.
      const panel=ease(.615,.74,y)*ease(.91,.75,y)*ease(0,.065,x)*ease(0,-.12,z);
      out[offset+3]=Math.round(127*panel);
    }
  }
  if(cursor!==support.length||cursor!==run.length)throw Error('Mismatched hand support');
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

const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
type Limb=ReturnType<typeof filmPose>['near'];

function soleDepth(id:0|1,c:number,sn:number){
  // Convex support points of the soles in shoes.py, heel to toe.
  const z=sn*(id?.954:1);
  return Math.max(-.048*z+.0963*c,-.035*z+.0971*c,.156*z+.097*c,
    .175*z+.0948*c,.19*z+.091*c,.202*z+.0869*c,.21*z+.0821*c,.212*z+.037*c);
}

function legAngles(back:number,down:number,upper:number,lower:number,margin:number){
  const aim=Math.atan2(back,down);
  const reach=Math.hypot(back,down);
  // Ease out before the fully extended knee reaches the singularity.
  const limit=upper+lower-margin;
  const span=reach<=limit?reach:limit+margin*(1-Math.exp((limit-reach)/margin));
  function bend(u:number,v:number){
    return Math.acos(Math.max(-1,Math.min(1,(span*span+u*u-v*v)/(2*u*span))));
  }
  return {pitch:(aim-bend(upper,lower))/rad,shin:(aim+bend(lower,upper))/rad};
}

function startLeg(id:0|1,near:boolean,opening:number,setPose:number,meters:number,drive:number,run:number,cycle:Limb){
  const r=rigs[id];
  // Zoe needs a flatter shoe while kneeling to clear the shorts.
  // Roll over the front toe only as the body starts moving forward.
  const preFoot=near
    ? mix(id?29:36,36,setPose)+10*setPose*ease(0,.35,meters)
    : mix(85,70,setPose);
  const foot=mix(mix(preFoot,near?74:25,drive),cycle.foot,run);
  // Keep both forefeet planted as the pelvis rises. Solve the knee
  // using the actual shoe toe and both segment lengths in bind space.
  const toe=(id?.954:1)*.21;
  const c0=Math.cos(foot*rad),s0=Math.sin(foot*rad);
  const lift=mix(id?.442:.439,id?.734:.752,setPose)+.088*ease(0,.39,meters);
  const down=lift-toe*s0-.0821*c0;
  const back=meters+toe*c0-.0821*s0-(near?(id?.109:.09):(id?-.406:-.425));
  const upper=Math.hypot(...sub(r.hip,r.knee)),lower=Math.hypot(...sub(r.knee,r.ankle));
  // The lead knee sits just outside the hip in the crouch. Project
  // both segments onto the lane plane before solving for the toe.
  const offset=upper*Math.sin(opening);
  const angles=legAngles(back,down,upper*Math.cos(opening),Math.sqrt(lower*lower-offset*offset),.026);
  const release=near?ease(.51,.68,meters):ease(.095,.25,meters);
  const recovery=ease(.235,.786,meters);
  // The first knee drive stays lower than the upright sprint cycle
  // while the chest is still pitched forward.
  const backLeg=mix(31,-59,recovery);
  const backShin=mix(53,31,recovery)+22*Math.sin(recovery*Math.PI);
  const pitch=mix(mix(angles.pitch,near?39:backLeg,release),cycle.hip,run*release);
  const shin=mix(mix(angles.shin,near?49:backShin,release),cycle.knee,run*release);
  return {pitch,shin,foot};
}

// RCB2 knuckle pivots (mm) and support rotations (axis-angle vectors in
// degrees) from the little finger to the thumb. Mirror across the lane.
const hands=[
  {pitch:-26.88,roll:46.12,turn:-51.34,
   pivots:[[299,740,67],[307,740,94],[310,740,119],[303,740,148],[271,811,114]],
   bends:[[-1.79,-0.9,1.13],[9.22,4.54,31.12],[8.49,4.36,33.9],[12.48,3.12,44.66],[20.64,-32.65,-44.83]]},
  {pitch:-20.66,roll:51.89,turn:-50.76,
   pivots:[[249,755,24],[257,755,48],[261,755,73],[259,755,101],[237.9,810,72.6]],
   bends:[[0.68,0.16,6.53],[4.44,2.65,35.09],[4.08,2.2,38.55],[6.87,4.17,50.0],[23.58,-33.86,-36.91]]},
];

function startHands(id:0|1,rise:number){
  // Solve to the wrist. The arched hand stays level while the shoulders
  // travel over it. Subtract the height and reach of the support pose.
  const r=rigs[id];
  const arm=hinge(r.shoulder,r.elbow,0,.12);
  const forearm=hinge(r.elbow,r.wrist,-3,-.035);
  const hand=add(rotate(arm,sub(r.elbow,r.shoulder)),rotate(forearm,sub(r.wrist,r.elbow)));
  const line=id?.434:.447;
  rise-=id?0.08216:.08885;
  const trunkY=r.shoulder[1]-r.hip[1],trunkZ=r.shoulder[2]-r.hip[2];
  const a=Math.hypot(trunkY,trunkZ),b=Math.hypot(hand[1],hand[2]);
  const span=Math.hypot(line,rise);
  const bearing=Math.atan2(line,-rise);
  const shoulderPitch=bearing-Math.acos(Math.min(1,(a*a+span*span-b*b)/(2*a*span)));
  const support=shoulderPitch-Math.atan2(trunkZ,trunkY);
  const handPitch=Math.atan2(a*Math.sin(shoulderPitch)-line,rise+a*Math.cos(shoulderPitch));
  const armPitch=(handPitch-Math.atan2(-hand[2],-hand[1]))/rad;
  return {support,armPitch};
}

// A stride is shorter while driving out of the start. Invert the
// phase at touchdown, so a seek always finds the same planted shoe.
function stridePhase(m:number){
  return .34+(m-.76)/3.8+.39*(1-Math.exp((.76-m)/3));
}
function landing(phase:number){
  let m=.76+3.8*(phase-.73);
  for(let i=0;i<4;i++){
    const slope=1/3.8+.13*Math.exp((.76-m)/3);
    m-=(stridePhase(m)-phase)/slope;
  }
  return m;
}

function stance(id:0|1,phase:number,meters:number,side:number,origin:V,rise:number,leg:{pitch:number;shin:number;foot:number}){
  const rig=rigs[id];
  const cycle=phase+(side===1?0:.5);
  const t=cycle-Math.floor(cycle+.16);
  const approach=.036*ease(8,1,meters);
  const weight=ease(-.092-approach,-.002,t)*(1-ease(.19,.315,t))*ease(.78,1.11,meters);
  const thighRoll=-.058*side;
  const calfRoll=side*(-.078+.2*ease(38,107,leg.shin));
  if(!weight)return {...leg,thighRoll,calfRoll};
  // A short acceleration step needs a shorter reach and a longer
  // heel roll. Sample them at touchdown so the anchor stays fixed.
  const plant=landing(phase-t);
  const travel=meters-plant;
  const drive=Math.exp((.76-plant)/3)*ease(14,6,plant);
  const scale=id?.954:1;
  const foot=8-5*ease(0,.067,t)+61*ease(.08-.049*drive,.247+.039*drive,t);
  const angle=foot*rad,c=Math.cos(angle),sn=Math.sin(angle);
  // Keep the forefoot fixed in lane coordinates while the heel rises.
  const extent=soleDepth(id,c,sn);
  const up=.11*ease(-.001,-.095,t)+.27*ease(.19,.31,t);
  const back=origin[2]+travel-(.352-.19*drive)+.21*scale*c-.0821*sn;
  const down=rise-extent-up;
  const a=Math.hypot(...sub(rig.knee,rig.hip));
  const b=Math.hypot(...sub(rig.ankle,rig.knee));
  const abduction=Math.asin((side*.048-origin[0]-a*Math.sin(thighRoll))/b);
  const u=a*Math.cos(thighRoll),v=b*Math.cos(abduction);
  const angles=legAngles(back,down,u,v,.018);
  return {pitch:mix(leg.pitch,angles.pitch,weight),shin:mix(leg.shin,angles.shin,weight),
    foot:mix(leg.foot,foot,weight),thighRoll,calfRoll:mix(calfRoll,abduction,weight)};
}

// On the ground plane the shader projection of a transverse mark at
// z is X = (z - d*cos(yaw))*Y/(eyeHeight*sin(yaw)) + d*cot(yaw)/height.
// The SVG stores all metre marks as X=n*Y. One affine transform per
// frame places them in the same camera as the feet, including on seeks.
function laneMatrix(m:number,lead:number,eyeHeight:number,height:number,d:number,c:number,s:number){
  const scale=1/(eyeHeight*s);
  const phase=m-Math.floor(m);
  return [scale,0,(-d*c-lead-phase)*scale,1,d*c/(s*height),0];
}

export type SoleContact=(side:number,lateral:number,forward:number,clearance:number)=>void;

export function teamStride(id:0|1,meters:number,total:number,palette:Float32Array,ready=1,
  overlays:'all'|'shadows'|'none'='all',contact?:SoleContact){
  const r=rigs[id];
  // The optional lead-in ends at set. Key push and acceleration to distance
  // so slowing, pausing and seeking never move an athlete off their trace.
  const setPose=ease(.06,.68,ready),drive=ease(0,.78,meters);
  // Ease in and out without concentrating the hand turn at mid-swing.
  const initial=ease(.02,.62,meters);
  const armDrive=initial+.34*initial*(1-initial)*(1-2*initial);
  // Let the shoulders travel over the fingertips until the hands clear
  // the surface. The small counter-rotation acts on both segments.
  const catchAngle=meters<.14?meters/(id?.6:.66)/rad*(1-ease(.012,.14,meters)):0;
  const run=ease(.47,1.46,meters),free=ease(0,.48,meters);
  // Flex both elbows briefly as the hands release.
  const lift=(id?8:6)*ease(0,.036,meters)*(1-ease(.035,.24,meters))
    +2*ease(.035,.105,meters)*(1-ease(.105,.26,meters));
  const launch=1/(1+meters*.076)*(1-ease(10,32,meters));
  // Let the arms open before the chest dips. Both motions use remaining
  // distance only, without shifting the hips, feet or recorded finish.
  const remaining=total-meters;
  const sweep=ease(2.6,.04,remaining),finish=ease(1.58,.04,remaining);
  const phase=stridePhase(meters);
  const path=(id?.789:.813)+.065*(.5-.5*Math.cos((phase-.077)*Math.PI*4));
  const p=filmPose(phase,0,0);
  // Flatten the extra elbow rotation as the arms pass the waist.
  const swing=Math.cos((phase-.83)*Math.PI*2)**3;
  const twist=(p.near.shoulder-p.far.shoulder)*.0015*free;
  const hip:V=[0,r.hip[1],r.hip[2]];
  const root:V=[free*.012*Math.sin(phase*Math.PI*2),0,0];
  function action(s:number,a:typeof p.near,j:number){
    const near=s===1;
    const hip=side(r.hip,s),knee=side(r.knee,s),ankle=side(r.ankle,s);
    const opening=near && meters<.34 ? 7*rad*(1-ease(.06,.34,meters)) : 0;
    const leg=run<1?startLeg(id,near,opening,setPose,meters,drive,run,a):
      {pitch:a.hip,shin:a.knee,foot:a.foot};
    // Open the elbow on the backswing and bring the returning hand
    // toward the cheek. Keep the first, longer push and finish distinct.
    const stroke=.5+.5*s*swing;
    const open=stroke*(1-sweep);
    const high=(1-stroke)*(1-sweep);
    const arm=mix((near?-54:104)*armDrive,a.shoulder-5*high,run);
    const lower=a.elbow+(23+9*launch)*open-12*high;
    const forearm=mix(mix(-3,near?-151:54,armDrive),lower,run);
    const start:V=[root[0]+hip[0],0,s*.14*twist*ease(.5,.91,meters)];
    const {pitch,shin:calfPitch,foot:angleInCycle,thighRoll,calfRoll}=stance(id,phase,meters,s,start,path,leg);
    // Keep the heel behind the shorts at maximum knee flexion.
    const shin=calfPitch-(id?6*run*ease(113,150,calfPitch-pitch):0);
    // As the heel folds up, let the shoe follow the shin. Blend out
    // before the forward sweep, with no change to the planted sole.
    const flex=Math.max(0,shin-angleInCycle-12);
    const foot=angleInCycle+run*ease(67,95,shin)*flex*flex/(flex+8);
    // Keep the shoe in its starting lane until the toes leave the track.
    // Counter the hip sway with both leg segments, then blend into swing.
    const swingOut=near?ease(.53,.95,meters):ease(.115,.48,meters);
    // Zak needs extra clearance as the rear thigh passes the planted leg.
    const widen=id===0 && !near ? .16*ease(.115,.38,meters)*(1-ease(.455,.79,meters)) : 0;
    const thighAngle=(thighRoll-s*.015*(1-swingOut))*free-widen+opening;
    const brace=swingOut<1
      ? -Math.asin((root[0]+Math.hypot(...sub(knee,hip))*Math.sin(thighAngle))/Math.hypot(...sub(ankle,knee)))
      : 0;
    const thigh=hinge(hip,knee,pitch,thighAngle);
    const calf=hinge(knee,ankle,shin,mix(brace,calfRoll*free,swingOut));
    const joint=add(start,rotate(thigh,sub(knee,hip)));
    const end=add(joint,rotate(calf,sub(ankle,knee)));
    set(j,thigh,hip,start);
    set(j+1,calf,knee,joint);
    const angle=foot*rad,c=Math.cos(angle),sn=Math.sin(angle);
    set(j+2,mul(axis(0,angle),axis(1,-s*r.turn)),ankle,end);
    const y=end[1]-soleDepth(id,c,sn);
    return {end,c,sn,y,s,arm,forearm,j};
  }
  const near=action(1,p.near,3),far=action(-1,p.far,8);
  const ground=Math.max(-near.y,-far.y);
  let supportHeight=id?.82:.84;
  if(meters<.54){
    // Follow the planted shoe into the launch. Round the maximum
    // where shoe support and launch height meet, lifting by at most
    // one quarter of the band without sinking below the ground.
    const band=.0018;
    const gap=Math.max(0,band-Math.abs(supportHeight-ground));
    const rounded=Math.max(ground,supportHeight)+gap*gap/(4*band);
    supportHeight=mix(ground,rounded,ease(.37,.39,meters));
  }
  // Keep arm release tied to support. After toe-off, join the running
  // arc matching both slope and curvature at each end of the blend.
  const t=Math.max(0,Math.min(1,(meters-.54)/.54));
  const flight=mix(supportHeight,path,t*t*t*(10+t*(6*t-15)));
  const rise=Math.max(ground,flight);
  const {support,armPitch}=drive<1?startHands(id,supportHeight):{support:0,armPitch:0};
  const lean=mix(support,(p.tilt-5+launch*36+25*finish)*rad,ease(0,.665,meters));
  const trunk=mul(axis(1,twist),mul(axis(0,lean),axis(2,.037*Math.cos(phase*Math.PI*2)*free)));
  const track=(v:V)=>add(root,rotate(trunk,sub(v,hip)));
  const head=track(r.neck);
  const nod=axis(0,mix(57,p.nod-10+launch*21+20*finish,drive)*rad);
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
  // Carry the braid behind the shoulder through the forward lean.
  const braid=.32+.1*Math.sin(phase*Math.PI*4)+.48*finish+.58*launch;
  set(2,axis(0,mix(.92,braid,drive)),tie,add(head,rotate(nod,sub(tie,r.neck))));
  // Clear the sides of the shorts only after releasing the start pose.
  const release=ease(.35,1.12,meters);
  // Zoe needs a little more space between the fingers and the shorts.
  const clearance=id?.058*ease(.15,.33,meters):0;
  const spread=mix(.12+clearance+(id?.119:.091)*release,.38,sweep);
  const offset=armPitch*(1-armDrive)+catchAngle;
  for(const {s,j,arm,forearm} of [near,far]){
    const shoulder=side(r.shoulder,s),elbow=side(r.elbow,s),wrist=side(r.wrist,s);
    const socket=track(shoulder);
    const upperPitch=mix(arm+offset+lift,65+.39*arm,sweep);
    // Let the forearms trail the shoulders into the finish dip.
    const lowerPitch=mix(forearm+offset-.8*lift,39+.40*forearm,.5*sweep*(1+sweep));
    const fold=-.035+.075*release-.31*ease(-35,-116,forearm);
    const upper=hinge(shoulder,elbow,upperPitch,s*spread);
    const roll=s*mix(fold,.28,sweep);
    const lower=hinge(elbow,wrist,lowerPitch,roll);
    const joint=add(socket,rotate(upper,sub(elbow,shoulder)));
    set(j+3,upper,shoulder,socket);
    const palm=s===1?13:19;
    if(meters>=.79){
      // After release use the open-hand pose in the shader. No per-digit
      // rotations or extra draw calls during the rest of the race.
      set(j+4,lower,elbow,joint);
      for(let i=palm;i<palm+6;i++)palette.copyWithin(8*i,8*(j+4),8*(j+5));
      continue;
    }
    const hand=hands[id],brace=1-ease(.024,.79,meters);
    const aligned=mul(axis(1,s*hand.turn*rad*brace),hinge(elbow,wrist,0,0));
    const armRoll=mul(axis(0,lowerPitch*rad),axis(2,roll));
    set(j+4,mul(armRoll,aligned),elbow,joint);

    // Release the wrist before the fingers straighten. Pivot around the
    // same wrist centre as the forearm, including on a backwards seek.
    const wristPos=add(joint,rotate(lower,sub(wrist,elbow)));
    const pitch=lowerPitch+(hand.pitch-armPitch+3)*(1-ease(.014,s===1?.55:.57,meters));
    const flat=mul(axis(0,pitch*rad),axis(2,mix(roll,s*hand.roll*rad,1-ease(.025,.75,meters))));
    const openHand=mul(flat,aligned);
    set(palm,openHand,wrist,wristPos);
    const rest=mul(axis(0,hand.pitch*rad),axis(2,s*hand.roll*rad));
    const swing=mul(flat,[-rest[0],-rest[1],-rest[2],rest[3]]);
    const support=mul(rest,aligned);
    const flex=.5*rad*(1-ease(.02,s===1?.76:.57,meters));
    for(let i=0;i<5;i++){
      const [a,b,c]=hand.pivots[i],pivot:V=[s*a/1000,b/1000,c/1000];
      const [x,y,z]=hand.bends[i],length=Math.hypot(x,y,z);
      const angle=length*flex,f=Math.sin(angle)/length;
      const bend:Q=[x*f,s*y*f,s*z*f,Math.cos(angle)];
      const knuckle=add(wristPos,rotate(openHand,sub(pivot,wrist)));
      set(palm+1+i,mul(swing,mul(bend,support)),pivot,knuckle);
    }
  }
  const yaw=1.04+.14*(1-drive)+.72*ease(.15,1,meters/total);
  const height=2.08,distance=4.8,center=.89,lead=.08+.154*launch-.046*(1-drive);
  // The release channel also drives the transition to straight fingers.
  const curl=Math.min(1,meters/.63);
  const u=Math.max(0,3*curl-2);
  const grip=.73*(curl+u*u*(1-curl));
  // Roll the contact patch from midfoot towards the toe as the heel
  // rises. Both views use the same shoe and the same ground clearance.
  function patch({end,c,sn}:typeof near){
    return end[2]+(.054+.1*ease(0,.78,sn))*c-.097*sn;
  }
  if(contact){
    contact(near.s,near.end[0],patch(near),near.y+rise);
    contact(far.s,far.end[0],patch(far),far.y+rise);
  }
  // The compact solo lane and the stadium draw their own ground. Keep
  // every joint and camera value identical without projecting overlays.
  if(overlays==='none')return {yaw,height,distance,rise,phase,grip,center:center-rise,lead,marks:[],shadows:[]};
  const c=Math.cos(yaw),s=Math.sin(yaw);
  function project(x:number,z:number){
    const scale=1/(height*(1-(c*(z-lead)-s*x)/distance));
    return {x:(c*x+s*(z-lead))*scale,y:center*scale,scale};
  }
  function foot(leg:typeof near){
    const {end,c,y}=leg;
    const air=ease(0,.28,y+rise);
    const point=project(end[0],patch(leg));
    return {...point,angle:-.18*Math.cos(yaw),width:(.12+.19*Math.abs(c)+.11*air)*point.scale,
      height:(.07+.09*air)*point.scale,opacity:.94-.87*air};
  }
  const body=project(root[0],-.04);
  return {yaw,height,distance,rise,phase,grip,center:center-rise,lead,
    marks:overlays==='all'?laneMatrix(meters,lead,center,height,distance,c,s):[],shadows:[
    {...body,angle:0,width:1.13*body.scale,height:.186*body.scale,opacity:.56},foot(near),foot(far)
  ]};
}

// Reuse the same lane, anatomical axes and joint math when retargeting
// the motion to the asymmetric Creator bind pose.
export {type V,type Q,rigs,ease,mix,add,sub,side,mul,axis,rotate,hinge,soleDepth,legAngles,laneMatrix};
