import { add, axis, hinge, legAngles, mul, rigs, rotate, side, soleDepth, sub, teamStride,
  type Q, type V } from '../../street/motion/studio/teamStride.ts';

// A slow walk keeps a foot down throughout the transfer of weight. Retarget
// the same 25 Creator joints as the sprint, using the actual segment lengths.
function walk(id:0|1, cycle:number, pose:Float32Array){
  const rig=rigs[id];
  const phase=2*Math.PI*cycle;
  const swing=Math.cos(phase);
  const hip:V=[0,rig.hip[1],rig.hip[2]];
  const root:V=[.014*Math.sin(phase),-.022*Math.cos(phase*2),0];
  const trunk=axis(1,-.085*swing);
  function set(j:number,q:Q,pivot:V,target:V){
    const d=sub(target,rotate(q,pivot));
    pose.set(q,j*8);
    pose.set(mul([d[0]*.5,d[1]*.5,d[2]*.5,0],q),j*8+4);
  }
  set(0,trunk,hip,add(hip,root));
  set(1,axis(1,0),rig.neck,add(rig.neck,root));
  pose.copyWithin(16,8,16);
  const heels:number[]=[];
  for(const s of [-1,1]){
    const j=s>0?3:8;
    const start=side(rig.hip,s), knee=side(rig.knee,s), ankle=side(rig.ankle,s);
    const lift=.105*Math.max(0,-s*Math.sin(phase))**2;
    const {pitch,shin}=legAngles(-s*.245*swing,.726+root[1]-lift,
      Math.hypot(...sub(knee,start)),Math.hypot(...sub(ankle,knee)),.006);
    const upper=hinge(start,knee,pitch,0), lower=hinge(knee,ankle,shin,0);
    const socket=add(start,root);
    const joint=add(socket,rotate(upper,sub(knee,start)));
    const toe=add(joint,rotate(lower,sub(ankle,knee)));
    set(j,upper,start,socket);
    set(j+1,lower,knee,joint);
    set(j+2,axis(1,-s*rig.turn),ankle,toe);
    heels.push(toe[1]-soleDepth(id,1,0));
    // Opposite arm swing with a small amount of flexion at the elbow.
    const shoulder=side(rig.shoulder,s), elbow=side(rig.elbow,s), wrist=side(rig.wrist,s);
    const arm=hinge(shoulder,elbow,21*s*swing,.13*s);
    const forearm=hinge(elbow,wrist,25*s*swing-18,.025*s);
    const neck=add(add(hip,root),rotate(trunk,sub(shoulder,hip)));
    const bend=add(neck,rotate(arm,sub(elbow,shoulder)));
    set(j+3,arm,shoulder,neck);
    set(j+4,forearm,elbow,bend);
    for(let k=s>0?13:19;k<(s>0?19:25);k++)pose.copyWithin(k*8,(j+4)*8,(j+5)*8);
  }
  return -Math.min(...heels);
}

export function mapRunnerPose(id:0|1, pose:Float32Array, cycle:number, speed:number, breath:number){
  if(speed>=2.35){
    // Loop a fully extended stride, far from the start blocks and finish.
    const {rise,grip}=teamStride(id,38+cycle*3.8,100,pose,1,'none');
    return {rise,grip};
  }
  if(speed>0)return {rise:walk(id,cycle,pose),grip:.35};
  // Identity dual quaternions keep the shoes still. Raise just the torso,
  // head and arms in a shallow breathing cycle.
  pose.fill(0);
  for(let j=0;j<pose.length/8;j++){
    pose[j*8+3]=1;
    if(j<3||j===6||j===7||j>=11)pose[j*8+5]=breath*.007;
  }
  return {rise:0,grip:.35};
}
