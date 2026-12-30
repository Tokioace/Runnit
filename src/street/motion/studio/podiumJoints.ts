import { add, axis, hinge, mul, rigs, rotate, side, sub, teamPaletteSize, type Q, type V } from './teamStride.ts';

// Both poses start from the Creator bind pose. Keep each shoe planted and
// solve from the shoulder to the elbow, then carry all five digits with
// the wrist. The medal follows the chest, so neither pose twists the trunk.
export function podiumJoints(id:0|1,rank:2|3) {
  const rig=rigs[id];
  const pose=new Float32Array(teamPaletteSize);
  for(let i=3;i<pose.length;i+=8)pose[i]=1;
  function set(j:number,q:Q,pivot:V,target:V) {
    const d=sub(target,rotate(q,pivot));
    pose.set(q,j*8);
    pose.set(mul([d[0]*.5,d[1]*.5,d[2]*.5,0],q),j*8+4);
  }
  const silver=rank===2;
  const nod=mul(axis(1,silver?.09:-.11),axis(0,silver?-.07:.035));
  set(1,nod,rig.neck,rig.neck);
  pose.copyWithin(16,8,16);
  function arm(s:-1|1,upperPitch:number,spread:number,lowerPitch:number,roll:number){
    const j=s>0?6:11;
    const start=side(rig.shoulder,s),elbow=side(rig.elbow,s),wrist=side(rig.wrist,s);
    const upper=hinge(start,elbow,upperPitch,spread);
    const lower=hinge(elbow,wrist,lowerPitch,roll);
    const joint=add(start,rotate(upper,sub(elbow,start)));
    set(j,upper,start,start);
    set(j+1,lower,elbow,joint);
    const hand=s>0?13:19;
    // Rotate the palm out to face the stands, with the wrist fixed.
    const palm=silver&&s<0?mul(lower,axis(1,1.14)):lower;
    set(hand,palm,wrist,add(joint,rotate(lower,sub(wrist,elbow))));
    for(let i=hand+1;i<hand+6;i++)pose.copyWithin(i*8,hand*8,(hand+1)*8);
  }
  if(silver){
    // Outer arm raised in celebration, inside arm relaxed.
    arm(-1,-30,-.85,-160,-.12);
    arm(1,6,.22,-24,.06);
  }else{
    // Hands on hips with elbows clear of the jersey and medal.
    arm(1,6,.61,-39,-.66);
    arm(-1,4,-.68,-44,.74);
  }
  return pose;
}
