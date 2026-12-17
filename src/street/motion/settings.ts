/** Cosmetic preferences only. No account data, public identifier or race metrics. */
export const choices = {
  model: ['Mann', 'Frau'],
  face: ['Markant', 'Oval', 'Schmal'],
  skin: ['#ffcc9b', '#df935d', '#c17143', '#84402d', '#582a26', '#3b211f'],
  hair: ['Undercut', 'Locken', 'Ponytail', 'Kurz', 'Buzz Cut', 'High Braids', 'Top Knot'],
  tint: ['#221b2c', '#713929', '#d09456', '#e6e8ed', '#105579', '#aa304a'],
  build: ['Schlank', 'Athletisch', 'Kräftig'],
  top: ['Track Jacket', 'Singlet', 'Team Shirt', 'Street Hoodie', 'Air Shell', 'Varsity', 'Speed Suit', 'Pit Crew', 'Court Jersey'],
  legs: ['Tights', 'Shorts', 'Jogger', 'Race Split', 'Cargo', 'Compression', 'Basketball', 'Capri'],
  shoes: ['Sprint', 'Street', 'High-Top', 'Air Glide', 'Trail Grip', 'Circuit', 'Skyline'],
  accessory: ['Visier', 'Ohne', 'Stirnband', 'Headset', 'Kreolen', 'Pulse Shades', 'Sprint Shield', 'Alpine'],
  accent: ['#bdff00', '#00dcff', '#ff884a', '#fe44a3', '#f7fbff', '#ad98ff'],
  fabric: ['#10284a', '#e3effc', '#206eda', '#232435', '#84395a', '#0b766f'],
};
// Append new choices only. Existing device slots and account backups store
// the indices, while the RCB2 file numbers its visor designs from zero.
export const visorAccessories = [0, 6, 7] as const;
export function visorStyle(accessory:number) {
  return visorAccessories.findIndex(value=>value===accessory);
}
export function hasVisor(accessory:number) {
  return visorStyle(accessory)!==-1;
}

export type Look = Record<keyof typeof choices, number>;
export const initialLook: Look = {
  model: 0, face: 0, skin: 1, hair: 0, tint: 0, build: 1, top: 0, legs: 0, shoes: 0,
  accessory: 0, accent: 0, fabric: 0,
};
// The switch offers matching starting looks until the first manual edit.
// Subsequent model changes preserve every selected garment and colour.
const secondLook: Look = { ...initialLook, model:1, face:1, skin:2,
  hair:5, tint:1, top:3, legs:3, shoes:2, accent:3, fabric:3 };
// These are explicit full-character choices. The collection changes clothes
// only, and opening the Creator must keep the owner's last fitted identity.
export const coachLooks = {
  Zak: {...initialLook,top:3,legs:3,accent:1,fabric:3},
  Zoe: {...secondLook},
} satisfies Record<'Zak'|'Zoe', Look>;
export type CoachName = keyof typeof coachLooks;
export function switchModel(look: Look, model: number) {
  const preset = look.model ? secondLook : initialLook;
  return (Object.keys(choices) as (keyof Look)[]).every(k=>look[k]===preset[k])
    ? { ...(model ? secondLook : initialLook) } : {...look,model};
}
// Only the isolated shoe is identical for both silhouettes. Leave the
// existing URLs intact for the default model and the shared footwear.
export function catalogueKey(field:keyof Look,index:number,model:number) {
  return (model===1&&field!=='shoes'?'f-':'')+field+'-'+index;
}
export function parseLook(data: unknown): Look {
  const clean = { ...initialLook };
  if (!data || typeof data !== 'object') return clean;
  for (const key of Object.keys(choices) as (keyof Look)[]) {
    const n = (data as Look)[key];
    if (Number.isInteger(n) && n >= 0 && n < choices[key].length) clean[key] = n;
  }
  return clean;
}

export type Identity = { userId?: string };
// Discard demo outfits and coach choices together with the fictional runner.
const previewPrefs=new Map<string,string>()
function loadPref(userId: string | undefined, field: string) {
  if(userId==='street-luca')return previewPrefs.get(field)??null
  return localStorage.getItem('runnit:street:v1:' + JSON.stringify([userId ?? null, field]));
}
export function readPref(userId: string | undefined, field: string) {
  try { return loadPref(userId,field); }
  catch { return null; }
}
export function writePref(userId: string | undefined, field: string, value: string) {
  try {
    if(userId==='street-luca')previewPrefs.set(field,value)
    else localStorage.setItem('runnit:street:v1:' + JSON.stringify([userId ?? null, field]), value);
    if (field === 'audio' || field === 'pulse' || field === 'coach') {
      window.dispatchEvent(new Event('runnit:coach'));
    }
    return true;
  } catch { return false; }
}
export function getLook(userId?: string) {
  try { return parseLook(JSON.parse(readPref(userId, 'runner') || 'null')); }
  catch { return { ...initialLook }; }
}
export function saveLook(userId: string | undefined, look: Look) {
  const saved = writePref(userId, 'runner', JSON.stringify(parseLook(look)));
  if (saved) window.dispatchEvent(new Event('runnit:outfit'));
  return saved;
}
const fields=Object.keys(choices) as (keyof Look)[];
export function matchesArt(kit:Look, cached:Partial<Look>|undefined, stored:string|null){
  if(!cached || typeof cached!=='object')return false;
  // Single-model versions saved both records before the model field existed.
  // Only pair those records with each other. A newer look can share the same
  // colours and clothes without belonging to that original model.
  if(cached.model===undefined){
    if(!stored || kit.model!==0)return false;
    const original=JSON.parse(stored);
    if(!original || original.model!==undefined || Object.keys(original).length!==fields.length-1 ||
      fields.some(key=>original[key]!==cached[key]))return false;
    cached={...cached,model:0};
  }
  return Object.keys(cached).length===fields.length && fields.every(key=>kit[key]===cached[key]);
}

export function isRunnerImage(src:unknown):src is string {
  return typeof src==='string' && src.length<=300000 && /^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+=*$/.test(src);
}

type RunnerImages=Record<'body'|'portrait'|'head',string>;
function complete(images:RunnerImages){
  return isRunnerImage(images?.body)&&isRunnerImage(images?.portrait)&&isRunnerImage(images?.head);
}

// Only called by an explicit save. If a texture, head or shader was unavailable,
// preserve a complete set for this same owner and cut before doing GPU readback.
export function rememberLookArt(userId:string|undefined,look:Look,fitted:boolean,capture:()=>RunnerImages){
  try{
    const saved=JSON.parse(readPref(userId,'runner')||'null');
    if(!matchesArt(look,saved,null))return;
  }catch{return;}
  if(!fitted){
    // A storage exception cannot establish that the previous set is missing.
    let raw:string|null;
    try{raw=loadPref(userId,'runnerArt');}catch{return;}
    try{
      const cached=JSON.parse(raw||'null');
      if(matchesArt(look,cached?.look,null)&&complete(cached))return;
    }catch{ /* A broken cache can be replaced. */ }
  }
  const images=capture();
  if(complete(images))writePref(userId,'runnerArt',JSON.stringify({...images,look}));
}

export function shouldPlayIntro() {
  return readPref(undefined, 'intro') !== 'seen'
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
export function getCoach(userId?: string): 'Zak' | 'Zoe' {
  return readPref(userId, 'coach') === 'Zak' ? 'Zak' : 'Zoe';
}
