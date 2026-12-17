import {choices,hasVisor,visorAccessories,type Look} from '../settings.ts';

// A team kit uses the existing 12 appearance fields. No coach identity,
// extra storage flag or local variant number travels to the account.
export function teamLook(id:0|1, hidden:boolean,style=0):Look{
  return {
    model:id,face:id,skin:id?3:2,hair:id?5:0,tint:id,build:1,
    top:2,legs:3,shoes:0,accessory:hidden?(id?4:1):(visorAccessories[style]??0),accent:id?3:1,fabric:0
  };
}

export function teamModel(look:Look):0|1|undefined{
  const id=look.model;
  if(id!==0&&id!==1)return;
  const preset=teamLook(id,look.accessory!==0);
  // The cut determines the rig. All four palettes are independent.
  for(const key of Object.keys(preset) as (keyof Look)[]){
    if(key==='accessory'&&(look.accessory===1||hasVisor(look.accessory)))continue;
    if(key==='accent'||key==='fabric'||key==='skin'||key==='tint'){
      if(!Number.isInteger(look[key])||!choices[key][look[key]])return;
    }else if(look[key]!==preset[key])return;
  }
  return id;
}

// Preserve the artist-authored skin and strand values at the original
// palette indices. The gallery also draws with these overrides disabled.
export function teamColors(look:Look){
  const original=teamLook(look.model===1?1:0,false);
  return {
    accent:choices.accent[look.accent],fabric:choices.fabric[look.fabric],
    skin:look.skin===original.skin?undefined:choices.skin[look.skin],
    hair:look.tint===original.tint?undefined:choices.tint[look.tint]
  };
}
