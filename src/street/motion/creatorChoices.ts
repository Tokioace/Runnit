import { randomIndex } from '../../lib/randomIndex.ts';
import { choices, switchModel, teamLook, type Look } from './settings.ts';
import { collection } from './studio/collection.ts';

// These are existing storage IDs, not new offsets in the look or replay.
// The editor offers one rail per model. Legacy looks may still contain
// any previously valid combination, including in the three private slots.
const ids=Object.fromEntries(Object.entries(choices).map(([field,items])=>
  [field,Array.from(items.keys())])) as Record<keyof Look,number[]>;
const models=[
  {face:[0,2,5,7,8],hair:[0,1,3,4,8]},
  {face:[1,3,4,6],hair:[2,5,6,7,9]},
] as const;

export function creatorOptions(model:number,field:keyof Look):readonly number[] {
  return field==='face'||field==='hair' ? models[model===1?1:0][field] : ids[field];
}

// A draft lives only in this editor. Undo restores both sides of a switch,
// while Save, backups and thumbnails receive only the current look.
export type CreatorDraft={look:Look;other?:Look};
export function editCreator(draft:CreatorDraft,next:Look):CreatorDraft {
  return {look:next,other:next.model===draft.look.model?draft.other:draft.look};
}

export function creatorModel({look,other}:CreatorDraft,model:number):Look {
  if(look.model===model)return look;
  if(other?.model===model)return other;
  const {face,hair}=teamLook(model===1?1:0,false);
  return {...switchModel(look,model),face,hair};
}

export function mixCreator(look:Look,newRunner:boolean,draw=randomIndex):Look {
  const next={...look};
  const fields=Object.keys(newRunner?choices:collection[0].outfit) as (keyof Look)[];
  for(const field of fields){
    if(field==='model')continue;
    const options=creatorOptions(look.model,field);
    next[field]=options[draw(options.length)];
  }
  return next;
}
