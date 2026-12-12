/** Cosmetic preferences only. No account data, public identifier or race metrics. */
export const choices = {
  face: ['Markant', 'Oval', 'Schmal'],
  skin: ['#ffcc9b', '#df935d', '#c17143', '#84402d', '#582a26', '#3b211f'],
  hair: ['Undercut', 'Locken', 'Ponytail', 'Kurz', 'Buzz Cut'],
  tint: ['#221b2c', '#713929', '#d09456', '#e6e8ed', '#105579', '#aa304a'],
  build: ['Schlank', 'Athletisch', 'Kräftig'],
  top: ['Track Jacket', 'Singlet', 'Team Shirt'],
  legs: ['Tights', 'Shorts', 'Jogger'],
  shoes: ['Sprint', 'Street', 'High-Top'],
  accessory: ['Visier', 'Ohne', 'Stirnband', 'Headset'],
  accent: ['#bdff00', '#00dcff', '#ff884a', '#fe44a3', '#f7fbff', '#ad98ff'],
  fabric: ['#10284a', '#e3effc', '#206eda', '#232435', '#84395a', '#0b766f'],
};
export type Look = Record<keyof typeof choices, number>;
export const initialLook: Look = {
  face: 0, skin: 1, hair: 0, tint: 0, build: 1, top: 0, legs: 0, shoes: 0,
  accessory: 0, accent: 0, fabric: 0,
};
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
export function readPref(userId: string | undefined, field: string) {
  try {
    return localStorage.getItem('runnit:street:v1:' + JSON.stringify([userId ?? null, field]));
  } catch { return null; }
}
export function writePref(userId: string | undefined, field: string, value: string) {
  try {
    localStorage.setItem('runnit:street:v1:' + JSON.stringify([userId ?? null, field]), value);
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
export function shouldPlayIntro() {
  return readPref(undefined, 'intro') !== 'seen'
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
export function getCoach(userId?: string): 'Zak' | 'Zoe' {
  return readPref(userId, 'coach') === 'Zak' ? 'Zak' : 'Zoe';
}
