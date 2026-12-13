import type {Look} from '../settings';

// A collection can change gear only. Hair, body and facial features stay
// on the same runner, including unsaved edits from earlier in the session.
type Outfit = Pick<Look,'top'|'legs'|'shoes'|'accessory'|'accent'|'fabric'>;
export const collection: {name:string; outfit:Outfit}[] = [
  {name:'Polar Drift', outfit:{top:4, legs:2, shoes:3, accessory:5, accent:1, fabric:1}},
  {name:'Sunset Club', outfit:{top:7, legs:4, shoes:4, accessory:3, accent:2, fabric:3}},
  {name:'Neon Relay', outfit:{top:6, legs:5, shoes:0, accessory:0, accent:0, fabric:2}},
  {name:'Midnight Jam', outfit:{top:8, legs:6, shoes:2, accessory:2, accent:3, fabric:0}},
  {name:'Coastline', outfit:{top:5, legs:1, shoes:6, accessory:4, accent:4, fabric:5}},
];
