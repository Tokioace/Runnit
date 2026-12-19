import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comicModel} from '../src/street/motion/studio/comicModel.ts';
import {identityVertex} from '../src/street/motion/studio/identity.ts';

test('The profile geometry is applied in bind space before any replay pose',()=>{
  const shader=identityVertex(readFileSync(new URL('../src/street/motion/studio/comic.vert',import.meta.url),'utf8'));
  assert.doesNotMatch(shader,/\/\/ (IDENTITY_|APPLY_IDENTITY)/);
  assert.match(shader,/uniform highp vec4 features/);
  assert.match(shader,/features.x!=5.\*model/);
  assert.ok(shader.indexOf('features.x!=5.*model')<shader.indexOf('vec4 a=bones[i]'));
  const fit=shader.indexOf('outfit.w>.5&&!identityFit(p,n,dye,tag)');
  assert.ok(fit>shader.indexOf('vec3 p=local;')&&fit<shader.indexOf('pose(p,n);'));
  assert.match(shader,/if\(dye.r>=0\.\)base=dye/);
});

for(const [id,name] of ['zak','zoe'].entries()){
  test(name+' optical panels and hair locks stay on independent triangle grids',()=>{
    const asset=readFileSync(new URL('../public/street/athletes/'+name+'-comic.bin',import.meta.url));
    const {vertices,indices}=comicModel(Uint8Array.from(asset).buffer,id);
    const group=new Uint16Array(vertices.length/14);
    let next=0;
    function panels(start,count,size,tag){
      assert.ok(start+size*count<=group.length);
      for(let k=0;k<count;k++){
        ++next;
        for(let v=start+k*size;v<start+(k+1)*size;v++){
          assert.equal(vertices[v*14+12],tag,'material of vertex '+v);
          assert.equal(group[v],0);
          group[v]=next;
        }
      }
    }
    panels(0,1,61*11,7);
    panels(914,1,65*9,6);
    panels(2108,1,65*9,6);
    panels(id?62294:61479,1,1024,5);
    if(id){
      panels(63318,10,30*7,5);
      panels(68603,10,30*7,5);
      panels(74924,8,30*7,5);
      panels(81252,8,30*7,5);
    }else{
      panels(62503,17,9*9,5);
      panels(66400,64,9*9,5);
    }
    const used=new Set();
    for(let k=0;k<indices.length;k+=3){
      const panel=group[indices[k]];
      if(panel!==group[indices[k+1]]||panel!==group[indices[k+2]])
        assert.fail('triangle '+k/3+' stretches across separate panels');
      used.add(panel);
    }
    assert.equal(used.size,next+1);
  });
}
