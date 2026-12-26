import {choices,teamLook,type Look} from '../settings.ts';
export {teamLook,teamModel} from '../settings.ts';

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
