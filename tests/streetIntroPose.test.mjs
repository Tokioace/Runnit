import test from 'node:test';
import assert from 'node:assert/strict';
import { filmPose, victoryPose, victoryArm } from '../src/street/motion/introPose.ts';

test('cinematic ready stance plants both shoes and knuckles at the line', () => {
  const { near, far, y, shoulderY }=filmPose(0,1,1);
  for(const limb of [near, far]) {
    assert.ok(Math.abs(y+limb.reach-376)<2);
    const hand=shoulderY+61*Math.cos(limb.shoulder*Math.PI/180)+75*Math.cos(limb.elbow*Math.PI/180);
    assert.ok(Math.abs(y+hand-376)<3);
  }
  assert.deepEqual(filmPose(0,1,1),filmPose(.66,1,1));
});

test('athletes alternate support with flight and never clip through the ground during the stride', () => {
  const stance=new Set();
  for(let i=0; i<100; i++){
    const pose=filmPose(i/100,0,0);
    const a=pose.y+pose.near.reach,b=pose.y+pose.far.reach;
    assert.ok(a<=376.00001 && b<=376.00001);
    stance.add(a>375.9?'near':b>375.9?'far':'flight');
    const mirror=filmPose(.5+i/100,0,0);
    for(const angle of ['hip','knee','foot','shoulder','elbow']) {
      assert.ok(Math.abs(pose.near[angle]-mirror.far[angle])<.00001);
    }
  }
  assert.deepEqual(stance,new Set(['near','far','flight']));
});

test('after the tape the feet stay planted and all six elbows track the upper arm through the salute', () => {
  for (let lane=0;lane<3;lane++){
    const previous=[];
    for (let frame=0;frame<=120;frame++) {
      const t=frame/120;
      const pose=victoryPose(t*.71+[.35,.81,.07][lane]);
      assert.ok(Math.abs(pose.y+Math.max(pose.near.reach,pose.far.reach)-376)<1e-6);
      for (const [i,limb] of [pose.near,pose.far].entries()){
        const {upper,lower,end}=victoryArm(t,lane,i? -1:1,limb);
        assert.ok(Math.abs(Math.hypot(...end)-61)<1e-6);
        assert.ok(upper>=lower && upper-lower<130);
        if(frame)assert.ok(Math.hypot(...end.map((p,j)=>p-previous[i][j]))<6);
        previous[i]=end;
      }
    }
  }
});

test('the three salutes land separately and relax before the cut to the logo', () => {
  const {near,far}=victoryPose(.4);
  const zak=victoryArm(.53,0,-1,near);
  const lead=victoryArm(.58,1,-1,near);
  const zoe=victoryArm(.71,2,1,far);
  assert.ok(zak.end[1]<0 && lead.end[1]>45 && zoe.end[1]<0);
  assert.ok(lead.end[2]<0 && zoe.end[2]>0);
  assert.ok(victoryArm(.84,1,-1,near).upper>lead.upper+10);
  assert.equal(victoryArm(.2,2,1,far).upper,far.shoulder);
});
