import test from 'node:test';
import assert from 'node:assert/strict';
import { introKit } from '../src/street/motion/introTrack.ts';
import { choices, initialLook, switchModel } from '../src/street/motion/settings.ts';

test('film hairstyles and coach braids stay on valid joints in the shared 16-bit mesh',()=>{
  for(const hair of choices.hair.keys()){
    const look={...switchModel(initialLook,hair%2),hair};
    const m=introKit(look,false);
    const count=m.vertices.length/10;
    assert.ok(Number.isInteger(count)&&count<=65536);
    assert.ok(m.vertices.every(Number.isFinite));
    assert.ok(m.indices.every(index=>index<count));
    const locks=new Set();
    for(let i=9;i<m.vertices.length;i+=10){
      const joint=m.vertices[i];
      assert.ok(joint>=0&&joint<42);
      if(joint%1===.25)locks.add(Math.floor(joint));
    }
    assert.ok(locks.has(1)&&locks.has(29)&&locks.has(30));
    assert.ok(m.gateStart>m.railStart&&m.gateStart<m.roadStart);
    assert.equal(m.indices.length,m.roadStart+6);
  }
});

test('the ghost preview builds neither the film gate nor the cinematic hair layers',()=>{
  for(const rival of [undefined,switchModel(initialLook,1)]){
    const m=introKit(initialLook,true,rival);
    assert.equal(m.gateStart,m.roadStart);
    assert.ok(m.vertices.every((value,i)=>i%10!==9||value%1!==.25));
  }
});

test('each film glove has four separate knuckles and a thumb on the palm side',()=>{
  const {vertices}=introKit(initialLook,false);
  for(const lane of [0,1,2]){
    for(const side of [1,-1]){
      const wrist=14*lane+(side===1?7:12);
      const knuckles=new Set();
      let thumb=false;
      for(let i=0;i<vertices.length;i+=10){
        if(vertices[i+9]!==wrist)continue;
        const x=vertices[i],y=vertices[i+1],z=side*vertices[i+2];
        if(y<=-72&&Math.abs(z)<4)knuckles.add(Math.round(x/5+.5));
        if(y<=-69&&x>2&&z< -8)thumb=true;
      }
      assert.equal(knuckles.size,4);
      assert.ok(thumb);
    }
  }
});
