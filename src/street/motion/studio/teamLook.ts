import type {Look} from '../settings';

// A team kit uses the existing 12 appearance fields. No coach identity,
// extra storage flag or local variant number travels to the account.
export function teamLook(id:0|1, hidden:boolean):Look{
  return {
    model:id,face:id,skin:id?3:2,hair:id?5:0,tint:id,build:1,
    top:2,legs:3,shoes:0,accessory:hidden?(id?4:1):0,accent:id?3:1,fabric:0
  };
}

export function teamModel(look:Look):0|1|undefined{
  const id=look.model;
  if(id!==0&&id!==1)return;
  const preset=teamLook(id,look.accessory!==0);
  // Only cloth and trim are variable. Editing an unsupported cut returns
  // to the modular studio, where the actual selected piece can be fitted.
  for(const key of Object.keys(preset) as (keyof Look)[]){
    if(key!=='accent'&&key!=='fabric'&&look[key]!==preset[key])return;
  }
  return id;
}
