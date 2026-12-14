// Imported by the disposable, offline simulator source copy only.
import { isBundledIosLocation } from '../src/lib/authRedirect.ts';
import { createNativeAuthStorage } from '../src/lib/nativeAuthStorage.ts';
import { supabase } from '../src/lib/supabaseClient.ts';
import { assertOfflineAccount, getOfflineSession } from './ios-offline-account.ts';

const accountId='00000000-0000-4000-8000-000000000953';
const key='sb-runnit-preview-auth-token';
type Bridge=NonNullable<Parameters<typeof createNativeAuthStorage>[0]>;
type Surface='account-seed'|'account-home'|'account-sprint'|'account-profile'|'account-exit';
const failure=()=>new Error('Offline account evidence unavailable');
const wait=(ms:number)=>new Promise(resolve=>window.setTimeout(resolve,ms));

function ready(selector:string) {
  const item=document.querySelector<HTMLElement>(selector);
  if(!item || !item.isConnected || item.matches(':disabled,[aria-disabled=true]'))return null;
  const box=item.getBoundingClientRect();
  const center=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
  return box.width>0 && box.height>0 && box.bottom<=innerHeight && box.top>=0 &&
    box.left>=0 && box.right<=innerWidth && center && item.contains(center) ? item : null;
}
async function until<T>(read:()=>T | null | false | undefined):Promise<T> {
  for(let n=0;n<240;n++){
    if(document.visibilityState==='visible' && document.fonts.status==='loaded'){
      const value=read();
      if(value)return value;
    }
    await wait(100);
  }
  throw failure();
}

export async function startAccountSmoke():Promise<void>{
  const bridge=(window as Window & {Capacitor?:Bridge}).Capacitor;
  if(!bridge || !isBundledIosLocation(location.href) || location.pathname!=='/' ||
    location.search || location.hash || import.meta.env.VITE_SUPABASE_URL!=='https://runnit-preview.invalid' ||
    import.meta.env.VITE_IOS_PREVIEW_SMOKE!=='true')return;
  const ping=await bridge.nativePromise('RunnitSensorProbe','previewPing',{});
  if(!ping || typeof ping!=='object' || !('ready' in ping) || ping.ready!==false ||
    !('account' in ping) || !['seed','restore'].includes(String(ping.account)) ||
    Object.keys(ping).sort().join(',')!=='account,ready')return;
  const storage=createNativeAuthStorage(bridge);
  const legacy=await storage.getItem('sb-runnit-upgrade951-auth-token');
  if(!legacy || JSON.parse(legacy).schema!=='runnit-951-upgrade-v1')throw failure();
  async function marker(surface:Surface){
    await document.fonts.ready;
    await wait(350);
    if(document.visibilityState!=='visible' || localStorage.getItem(key)!==null ||
       sessionStorage.getItem(key)!==null || document.documentElement.scrollWidth>innerWidth ||
       await storage.getItem('sb-runnit-upgrade951-auth-token')!==legacy)throw failure();
    assertOfflineAccount();
    await bridge!.nativePromise('RunnitSessionVault','previewSmokeComplete',{surface});
  }
  const session=await supabase.auth.getSession();
  if(session.error)throw failure();
  if(ping.account==='seed'){
    if(session.data.session || await storage.getItem(key)!==null)throw failure();
    // The SDK obtains the synthetic user through its ordinary auth request,
    // and persists the session using its production Keychain adapter.
    await until(()=>document.querySelector('main.sr-home,main.run-film'));
    const created=await supabase.auth.setSession(getOfflineSession());
    if(created.error || created.data.user?.id!==accountId ||
      JSON.parse(await storage.getItem(key)??'null')?.user?.id!==accountId)throw failure();
    return marker('account-seed');
  }
  // No setSession on the new process. A failed restore must not be repaired here.
  const restored=session.data.session;
  if(restored?.user.id!==accountId ||
      JSON.parse(await storage.getItem(key)??'null')?.access_token!==restored.access_token)throw failure();
  const user=await supabase.auth.getUser();
  if(user.error || user.data.user?.id!==accountId)throw failure();
  let intro=false, dismissed=false;
  await until(()=>{
    const play=ready('.run-film.shot-8 .run-start');
    if(play && !intro){intro=true;play.click();return null;}
    const skip=ready('dialog[open] button[aria-label="Tutorial überspringen"]');
    if(skip && !dismissed){dismissed=true;skip.click();return null;}
    const home=document.querySelector('main.sr-home[aria-busy=false]');
    return !document.querySelector('dialog[open]') && home?.querySelector('h1')?.textContent?.includes('AeroPilot') &&
      ready('.sr-action .aero-cta');
  });
  const distances=Array.from(document.querySelectorAll('.sr-distances button'),b=>b.getAttribute('aria-label'));
  if(distances.join(',')!=='50 Meter,60 Meter,100 Meter')throw failure();
  (await until(()=>ready('.sr-distances [aria-label="60 Meter"]'))).click();
  const race=()=>ready('.sr-action a.aero-cta[href^="/races?"][href*="distance=60"]');
  await until(race);
  await marker('account-home');
  // A visible refresh during simctl capture can replace the link.
  // Only activate a currently visible, hit-tested 60 m action, once.
  (await until(race)).click();
  await until(()=>location.pathname==='/races' && ready('.sr-race-setup a.aero-cta'));
  const picks=Array.from(document.querySelectorAll('.sr-race-picks[aria-label="Sprintdistanz"] button'));
  if(picks.map(b=>b.textContent).join(',')!=='50 m,60 m,100 m' ||
     picks[1].getAttribute('aria-pressed')!=='true')throw failure();
  await marker('account-sprint');
  (await until(()=>ready('a[aria-label="Profil"][href="/profile"]'))).click();
  await until(()=>location.pathname==='/profile' &&
    document.querySelector('.st-identity h1')?.textContent?.includes('AeroPilot') &&
    Array.from(document.querySelectorAll('.st-last a')).some(a=>/Archiv.*75 m/.test(a.textContent??'')));
  await marker('account-profile');
  const logout=await supabase.auth.signOut({scope:'local'});
  const after=await supabase.auth.getSession();
  if(logout.error || after.error || after.data.session || await storage.getItem(key)!==null)throw failure();
  await until(()=>!document.querySelector('.st-identity') && !document.body.innerText.includes('AeroPilot'));
  await marker('account-exit');
}
