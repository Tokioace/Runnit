import test from 'node:test'
import assert from 'node:assert/strict'
import {choices,coachLooks,parseLook,teamLook} from '../src/street/motion/settings.ts'
import {creatorOptions,creatorModel,editCreator,mixCreator} from '../src/street/motion/creatorChoices.ts'

test('model rails partition the existing face and hairstyle IDs without changing any other rail',()=>{
  const rail=(model,field)=>creatorOptions(model,field).map(id=>choices[field][id])
  assert.deepEqual(rail(0,'face'),['Markant','Schmal','Kantig','Lang','Breit'])
  assert.deepEqual(rail(1,'face'),['Oval','Rund','Diamant','Herz'])
  assert.deepEqual(rail(0,'hair'),['Undercut','Locken','Kurz','Buzz Cut','Mohawk'])
  assert.deepEqual(rail(1,'hair'),['Ponytail','High Braids','Top Knot','Space Buns','Wave Bob'])
  for(const field of Object.keys(choices)){
    const both=[...creatorOptions(0,field),...creatorOptions(1,field)]
    if(field==='hair'||field==='face')assert.deepEqual(both.sort((a,b)=>a-b),[...choices[field].keys()])
    else for(const id of [0,1])assert.deepEqual(rail(id,field),choices[field])
  }
  for(const look of [coachLooks.Zak,coachLooks.Zoe,teamLook(0,false),teamLook(1,false)])
    for(const field of ['face','hair'])assert.ok(creatorOptions(look.model,field).includes(look[field]))
})

test('model switches restore independent complete drafts, including after a slot and undo',()=>{
  const first=Object.freeze({...teamLook(0,false),face:8,hair:1,top:7,legs:4,tint:3})
  const start={look:first}
  const switched=editCreator(start,creatorModel(start,1))
  assert.deepEqual(switched.look,{...first,model:1,face:1,hair:5})
  const second=Object.freeze({...switched.look,face:6,hair:9,top:4,tint:2})
  const fitted=editCreator(switched,second)
  const returning=editCreator(fitted,creatorModel(fitted,0))
  assert.deepEqual(returning.look,first)
  const changed=editCreator(returning,{...first,face:5})
  assert.deepEqual(creatorModel(changed,1),second)
  const slot=editCreator(changed,coachLooks.Zoe)
  assert.deepEqual(creatorModel(slot,0),changed.look)
  assert.equal(creatorModel(slot,1),coachLooks.Zoe)
  // The earlier state is still a valid undo target for both models.
  assert.equal(creatorModel(changed,1),second)
  assert.equal(creatorModel(fitted,0),first)
  assert.equal(Object.keys(slot.look).length,12)
})

test('old mixed looks survive preview, clothing edits and round trips without an implicit replacement',()=>{
  for(const prior of [{...teamLook(0,false),face:6,hair:7},{...teamLook(1,false),face:5,hair:8}]){
    const look=Object.freeze(parseLook(prior))
    for(const field of ['face','hair'])assert.equal(creatorOptions(look.model,field).indexOf(look[field]),-1)
    const fitted=mixCreator(look,false,()=>0)
    assert.deepEqual([fitted.face,fitted.hair],[prior.face,prior.hair])
    const draft=editCreator({look},fitted)
    const changed=editCreator(draft,creatorModel(draft,1-look.model))
    assert.deepEqual(creatorModel(changed,look.model),fitted)
    const hair=creatorOptions(look.model,'hair')[0]
    assert.deepEqual(editCreator({look},{...look,hair}).look,{...prior,hair})
    assert.deepEqual(look,prior)
  }
})

test('random identities stay on the selected model and can reach every available face and hairstyle',()=>{
  for(const model of [0,1]){
    const before=Object.freeze(teamLook(model,false))
    const variants=Array.from({length:5},(_,i)=>mixCreator(before,true,n=>i%n))
    for(const look of variants){
      assert.equal(look.model,model)
      assert.deepEqual(parseLook(look),look)
    }
    for(const field of ['face','hair'])
      assert.deepEqual([...new Set(variants.map(look=>look[field]))],creatorOptions(model,field))
  }
})
