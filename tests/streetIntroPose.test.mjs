import test from 'node:test';
import assert from 'node:assert/strict';
import { filmPose } from '../src/street/motion/introPose.ts';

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
