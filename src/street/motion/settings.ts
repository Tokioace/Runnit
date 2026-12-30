/** Cosmetic preferences only. No account data, public identifier or race metrics. */
export const choices = {
  model: ['Mann', 'Frau'],
  face: ['Markant', 'Oval', 'Schmal', 'Rund', 'Diamant', 'Kantig', 'Herz', 'Lang', 'Breit'],
  skin: ['#ffcc9b', '#df935d', '#c17143', '#84402d', '#582a26', '#3b211f'],
  hair: ['Undercut', 'Locken', 'Ponytail', 'Kurz', 'Buzz Cut', 'High Braids', 'Top Knot', 'Space Buns', 'Mohawk', 'Wave Bob'],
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
// A team kit uses the existing 12 appearance fields. No coach identity,
// extra storage flag or local variant number travels to the account.
export function teamLook(id:0|1, hidden:boolean,style=0):Look{
  return {
    model:id,face:id,skin:id?3:2,hair:id?5:0,tint:id,build:1,
    top:2,legs:3,shoes:0,accessory:hidden?(id?4:1):(visorAccessories[style]??0),accent:id?3:1,fabric:0
  };
}

// The profile selects the rig. Clothing never selects a second body.
export function profileBody(look:Look):0|1{
  return look.model===1?1:0;
}

// This predicate recognises the original kit for authored colours and
// exact catalogues. It is deliberately not a renderer switch.
export function teamModel(look:Look):0|1|undefined{
  const id=look.model;
  if(id!==0&&id!==1)return;
  const preset=teamLook(id,look.accessory!==0);
  // Recognise the original cut independently of the four palettes.
  for(const key of Object.keys(preset) as (keyof Look)[]){
    if(key==='accessory'&&(look.accessory===1||hasVisor(look.accessory)))continue;
    if(key==='accent'||key==='fabric'||key==='skin'||key==='tint'){
      if(!Number.isInteger(look[key])||!choices[key][look[key]])return;
    }else if(look[key]!==preset[key])return;
  }
  return id;
}

// Keep the original modular presets for earlier device and account looks.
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
  const team = teamModel(look);
  if (team !== undefined && (model === 0 || model === 1)) {
    if (model === team) return {...look};
    const original = teamLook(team, false);
    const next = teamLook(model, false);
    // Keep an explicit "Ohne" choice and alternate lenses. Only Zoe wears hoops.
    next.accessory = look.accessory === 4 ? 1 : look.accessory;
    // Once edited the palette belongs to the runner, including colours that
    // happen to coincide with a default on either model.
    const palette = ['accent', 'fabric', 'skin', 'tint'] as const;
    if (palette.some(key => look[key] !== original[key])) {
      for (const key of palette) next[key] = look[key];
    }
    return next;
  }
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
  // Set model defaults before validating individual IDs. Explicit legacy
  // combinations, including zero IDs, still override both defaults.
  if ('model' in data && data.model === 1) {
    clean.face = secondLook.face;
    clean.hair = secondLook.hair;
  }
  for (const key of Object.keys(choices) as (keyof Look)[]) {
    const n = (data as Look)[key];
    if (Number.isInteger(n) && n >= 0 && n < choices[key].length) clean[key] = n;
  }
  return clean;
}

export type Identity = { userId?: string };
// Discard demo outfits and coach choices together with the fictional runner.
const previewPrefs=new Map<string,string>()
export function preferenceKey(userId:string|undefined, field:string) {
  return 'runnit:street:v1:' + JSON.stringify([userId ?? null, field]);
}
// Use the throwing read when a missing key would authorize a new write.
export function loadPref(userId: string | undefined, field: string) {
  if(userId==='street-luca')return previewPrefs.get(field)??null
  return localStorage.getItem(preferenceKey(userId,field));
}
export function readPref(userId: string | undefined, field: string) {
  try { return loadPref(userId,field); }
  catch { return null; }
}
export function writePref(userId: string | undefined, field: string, value: string) {
  try {
    if(userId==='street-luca')previewPrefs.set(field,value)
    else localStorage.setItem(preferenceKey(userId,field), value);
    if (field === 'audio' || field === 'pulse' || field === 'coach') {
      window.dispatchEvent(new Event('runnit:coach'));
    }
    return true;
  } catch { return false; }
}
// A new profile has the original team kit. Unreadable storage and corrupt
// data cannot establish an identity and must never select another runner.
export function parseProfileLook(raw:string|null):Look|undefined {
  try {
    if(raw===null)return teamLook(0,false);
    const saved=JSON.parse(raw);
    if(!saved||typeof saved!=='object'||Array.isArray(saved))return;
    const clean=parseLook(saved);
    const present=fields.filter(key=>Object.prototype.hasOwnProperty.call(saved,key));
    if(present.length&&present.every(key=>clean[key]===saved[key]))return clean;
  }catch{ /* A new read can recover on pageshow or the next outfit event. */ }
}
export function profileLook(userId?:string):Look|undefined {
  if(typeof window==='undefined'&&typeof localStorage==='undefined')return teamLook(0,false);
  try{return parseProfileLook(loadPref(userId,'runner'));}catch{ /* unavailable storage */ }
}
export function getLook(userId?: string) {
  try {
    const saved = JSON.parse(readPref(userId, 'runner') || 'null');
    // Keep the original parser defaults for partial, pre-model records.
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      const clean = parseLook(saved);
      if (fields.some(key => clean[key] === saved[key])) return clean;
    }
  } catch { /* Leave unreadable preferences untouched. */ }
  return teamLook(0, false);
}
export function saveLook(userId: string | undefined, look: Look, rememberArt?: () => void) {
  const clean=parseLook(look);
  const saved=JSON.stringify(clean);
  const legacy=legacyRunnerArt(userId,clean);
  if (!writePref(userId, 'runner', saved)) return false;
  // The studio verifies the saved look before exporting. Synchronous menu
  // listeners need both records by the time they receive this single event.
  try { rememberArt?.(); } catch { /* The outfit survives a failed capture. */ }
  if(legacy&&readPref(userId,'runner')===saved&&readPref(userId,'runnerArt')===legacy.raw)
    writePref(userId,'runnerArt',legacy.updated);
  window.dispatchEvent(new Event('runnit:outfit'));
  return true;
}
const fields=Object.keys(choices) as (keyof Look)[];
export function matchesArt(kit:Look, cached:Partial<Look>|undefined, stored:string|null){
  if(!cached || typeof cached!=='object')return false;
  let expected=cached;
  // Single-model versions saved both records before the model field existed.
  // Only pair those records with each other. A newer look can share the same
  // colours and clothes without belonging to that original model.
  if(cached.model===undefined){
    if(!stored || kit.model!==0)return false;
    let original:Partial<Look>;
    try { original=JSON.parse(stored); } catch { return false; }
    if(!original || typeof original!=='object' || Array.isArray(original) ||
      original.model!==undefined || Object.keys(original).length!==fields.length-1 ||
      fields.some(key=>original[key]!==cached[key]))return false;
    expected={...cached,model:0};
  }
  return Object.keys(expected).length===fields.length && fields.every(key=>kit[key]===expected[key]);
}

export function isRunnerImage(src:unknown):src is string {
  return typeof src==='string' && src.length<=300000 && /^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+=*$/.test(src);
}

// Version local images separately from the account's 12 saved choices.
// Earlier RCB2 captures remain valid unless a visible material changed.
export const runnerArtVersion={rig:'rcb2',materials:2} as const;
export function currentRunnerArt(look:Look,art:{rig?:unknown;materials?:unknown}|null,frame='body'){
  if(art?.rig!==runnerArtVersion.rig)return false;
  if(art.materials!==undefined)return art.materials===runnerArtVersion.materials;
  if(look.accent===4&&look.fabric===1)return false;
  return frame!=='body'||look.legs!==7;
}

type RunnerImages=Record<'body'|'portrait'|'head',string>;
function complete(images:RunnerImages){
  return isRunnerImage(images?.body)&&isRunnerImage(images?.portrait)&&isRunnerImage(images?.head);
}

// Only an unchanged pre-model pair can carry its images through an explicit
// save without a fresh capture. Preserve the original material version.
function legacyRunnerArt(userId:string|undefined,look:Look){
  if(look.model!==0)return;
  try{
    const stored=readPref(userId,'runner');
    if(!stored||JSON.parse(stored)?.model!==undefined)return;
    const raw=readPref(userId,'runnerArt');
    if(!raw)return;
    const art=JSON.parse(raw);
    if(art?.look?.model===undefined&&matchesArt(look,art?.look,stored)&&
      complete(art)&&currentRunnerArt(look,art,'portrait'))return {raw,updated:JSON.stringify({...art,look})};
  }catch{ /* Unreadable records cannot establish a matching pair. */ }
}

type StudioExport={userId:string|undefined;look:Look;raw:string};
// Only called by an explicit save. If a texture, head or shader was unavailable,
// preserve a complete set for this same owner and cut before doing GPU readback.
export function rememberLookArt(userId:string|undefined,look:Look,fitted:boolean,capture:()=>RunnerImages & {compactBody?:()=>string},last?:StudioExport){
  try{
    const saved=JSON.parse(readPref(userId,'runner')||'null');
    if(!matchesArt(look,saved,null))return;
  }catch{return;}
  // Only the live studio can vouch for its own exact, successfully written
  // export. A matching outfit or valid-looking data URL alone is insufficient.
  if(fitted&&last&&last.userId===userId&&matchesArt(look,last.look,null)
    &&readPref(userId,'runnerArt')===last.raw)return last;
  if(!fitted){
    // A storage exception cannot establish that the previous set is missing.
    let raw:string|null;
    try{raw=loadPref(userId,'runnerArt');}catch{return;}
    try{
      const cached=JSON.parse(raw||'null');
      if(matchesArt(look,cached?.look,null)&&complete(cached))return;
    }catch{ /* A broken cache can be replaced. */ }
  }
  const {compactBody,...images}=capture();
  if(!complete(images))return;
  const encode=()=>JSON.stringify({...images,look,...fitted?runnerArtVersion:{}});
  let raw=encode();
  if(!writePref(userId,'runnerArt',raw)){
    // Never delete an older image to make space. A failed replacement
    // leaves it intact, including when the compact retry also fails.
    if(!fitted||!compactBody)return;
    try{images.body=compactBody();}catch{return;}
    if(!isRunnerImage(images.body))return;
    raw=encode();
    if(!writePref(userId,'runnerArt',raw))return;
  }
  if(fitted)return {userId,look:{...look},raw};
}

export function shouldPlayIntro() {
  return readPref(undefined, 'intro') !== 'seen'
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
export function getCoach(userId?: string): 'Zak' | 'Zoe' {
  return readPref(userId, 'coach') === 'Zak' ? 'Zak' : 'Zoe';
}
