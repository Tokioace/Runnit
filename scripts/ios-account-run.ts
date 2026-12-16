// Imported by the disposable, offline simulator source copy only.
import { isBundledIosLocation } from '../src/lib/authRedirect.ts';
import { createNativeAuthStorage } from '../src/lib/nativeAuthStorage.ts';
import { nativeHapticsAvailable } from '../src/lib/nativeHaptics.ts';
import { supabase } from '../src/lib/supabaseClient.ts';
import { runPreviewSmoke, waitForEntry, checkDeniedLocation, verifyUpgrade951 } from '../src/lib/nativePreviewSmoke.ts';
import { assertOfflineAccount, hasFullBoard, rankingConsentReads } from './ios-candidate-transport.ts';

const accountId='00000000-0000-4000-8000-000000000953';
const privacyPath='/profile?classic=1&privacy=ranking&distance=60';
const privacyLink=()=>ready('.ranking-tools a[href="'+privacyPath+'"]');
const key='sb-runnit-preview-auth-token';
type Bridge=Parameters<typeof runPreviewSmoke>[0];
type Surface='account-verify'|'account-home'|'account-sprint'|'account-routes'|'account-rankings'|'account-profile'|'account-creator'|'account-exit';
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
// The 951 upgrade must leave the entire location action above the dock.
// Hit-test the edges too, without triggering a permission prompt or OSM call.
function locationActionVisible():boolean {
  const button=ready('.sr-loc>button[aria-haspopup="dialog"]');
  const dock=document.querySelector('.aero-base');
  if(!button || !dock || window.scrollY!==0)return false;
  const box=button.getBoundingClientRect();
  return box.height>=44 && box.bottom<=dock.getBoundingClientRect().top &&
    [box.top+3,box.bottom-3].every(y=>button.contains(document.elementFromPoint(box.left+box.width/2,y)));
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
  if(!ping || typeof ping!=='object' || !('ready' in ping))return;
  const keys=Object.keys(ping).sort().join(',');
  const upgrade=ping.ready===true && keys==='ready,upgrade951' && 'upgrade951' in ping && ping.upgrade951===true;
  const account=ping.ready===false && keys==='account,ready' && 'account' in ping ? ping.account : null;
  if(!upgrade && account!=='verify' && account!=='restore')return;
  const storage=createNativeAuthStorage(bridge);
  const legacy=await storage.getItem('sb-runnit-upgrade951-auth-token');
  if(!legacy || JSON.parse(legacy).schema!=='runnit-951-upgrade-v1')throw failure();
  const accountProof={id:accountId,proof:legacy};
  const look=(owner:string|null)=>localStorage.getItem('runnit:street:v1:'+JSON.stringify([owner,'runner']));
  const originalGuest=look(null);
  const backToProfile=()=>ready('a[aria-label="Zurück zum Profil"][href="/profile"]');
  const model=(index:1|2)=>ready('.kit-models button:nth-child('+index+')[aria-pressed=true]');
  function rendered(surface:Surface,rankingSearch:''|'?distance=60'=''){
    if(surface==='account-exit' || surface==='account-verify')return true;
    if(document.visibilityState!=='visible' || document.querySelector('main[role="status"]'))return false;
    if(surface==='account-home')return !!ready('.sr-action a.aero-cta[href*="distance=60"]');
    if(surface==='account-sprint'){
      const art=document.querySelector<HTMLImageElement>('.sr-mode-art');
      return location.pathname==='/races' && locationActionVisible() && !!ready('.sr-race-setup a.aero-cta') &&
        !!art?.complete && art.naturalWidth>0 &&
        document.querySelector('.sr-race-picks[aria-label="Sprintdistanz"] [aria-pressed=true]')?.textContent==='60 m';
    }
    if(surface==='account-routes'){
      const art=document.querySelector<HTMLImageElement>('.rt-hero-art');
      const course=ready('a.rt-course[href="/routes?id=20000000-0000-4000-8000-000000000953"]');
      const dock=document.querySelector('.aero-base');
      if(!course || !dock || course.getBoundingClientRect().bottom>dock.getBoundingClientRect().top)return false;
      return location.pathname==='/routes' && !!art?.complete && art.naturalWidth>0 &&
        !!ready('.rt-actions a[href="/routes?create=1"]') && !!ready('a.rt-discover[href="/routes?discover=1"]') &&
        !!course.textContent?.includes('Aero Park') && course.textContent.includes('eigene Version');
    }
    if(surface==='account-rankings'){
      const board=document.querySelector('.account-rankings');
      const row=ready('.account-rankings .soc-row .soc-line[data-rank="1"]');
      const dock=document.querySelector('.aero-dock');
      if(!hasFullBoard() || !row || !dock || row.getBoundingClientRect().bottom>dock.getBoundingClientRect().top)return false;
      return location.pathname==='/leaderboard' && location.search===rankingSearch && !location.hash && !!board &&
        !!ready('.aero-dock a[aria-current="page"][href="/leaderboard"]') &&
        board.querySelector('.soc-tabs button[aria-pressed=true]')?.textContent==='60 m' &&
        board.querySelectorAll('.soc-row').length===1 && row.querySelector('bdi')?.textContent==='NeonRush' &&
        row.querySelector('strong')?.textContent==='8,42 s' &&
        !board.querySelector('.soc-earned,.soc-standing,.soc-match,.ranking-retry,.soc-rank-loading') &&
        !board.textContent?.includes('AeroPilot') && !!privacyLink() &&
        !!ready('.soc-results a.soc-board-lock[href="'+privacyPath+'"]');
    }
    if(surface==='account-creator'){
      const preview=document.querySelector('svg.kit-model') ?? document.querySelector('canvas.kit-canvas');
      const box=preview?.getBoundingClientRect();
      return location.pathname==='/runner' && !!backToProfile() && !!model(2) &&
        !!preview && getComputedStyle(preview).visibility==='visible' && !!box && box.width>0 && box.height>0 && !!ready('button.aero-cta') &&
        JSON.parse(look(accountId)??'null')?.model===1 && look(null)===originalGuest;
    }
    return location.pathname==='/profile' && !!ready('.st-identity a.aero-cta') &&
      !!ready('.st-first-time[href="/races?mode=solo&distance=60"]') &&
      document.querySelector('.st-identity h1')?.textContent?.includes('AeroPilot') &&
      Array.from(document.querySelectorAll('.st-last a')).some(a=>/Archiv.*75 m/.test(a.textContent??'') &&
        a.querySelector('strong')?.textContent==='12,34 s');
  }
  async function marker(surface:Surface){
    await document.fonts.ready;
    await wait(350);
    await until(()=>rendered(surface));
    for(let i=0;i<3;i++){
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      if(!rendered(surface))throw failure();
    }
    if(document.visibilityState!=='visible' || localStorage.getItem(key)!==null ||
       sessionStorage.getItem(key)!==null || document.documentElement.scrollWidth>innerWidth)throw failure();
    // Both restarts and local logout must preserve the other runner's pending 75 m finish.
    await verifyUpgrade951(storage,accountProof);
    assertOfflineAccount();
    await bridge!.nativePromise('RunnitSessionVault','previewSmokeComplete',{surface});
    if(!rendered(surface))throw failure();
  }
  const session=await supabase.auth.getSession();
  if(session.error)throw failure();
  // The original SDK in the 951 export is the only source of the
  // synthetic session. Never repair a missing login in this installation.
  const restored=session.data.session;
  const saved=JSON.parse(await storage.getItem(key)??'null');
  if(restored?.user.id!==accountId || saved?.user?.id!==accountId ||
      !restored.refresh_token || saved.refresh_token!==restored.refresh_token ||
      saved.access_token!==restored.access_token || localStorage.getItem(key)!==null ||
      sessionStorage.getItem(key)!==null)throw failure();
  const user=await supabase.auth.getUser();
  if(user.error || user.data.user?.id!==accountId)throw failure();
  const archive=await supabase.from('ghost_run_sessions')
    .select('id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m')
    .eq('user_id',accountId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(6);
  const record=archive.data?.[0];
  if(archive.error || archive.data?.length!==1 || record?.user_id!==accountId ||
      record.id!=='10000000-0000-4000-8000-000000000953' || record.run_state!=='finished' ||
      record.target_distance_m!==75 || record.observed_distance_m!==75 || record.elapsed_ms!==12340)throw failure();
  assertOfflineAccount();
  let dismissed=false;
  const authenticatedHome=()=>until(()=>{
    const skip=ready('dialog[open] button[aria-label="Tutorial überspringen"]');
    if(skip && !dismissed){dismissed=true;skip.click();return null;}
    const home=document.querySelector('main.sr-home[aria-busy=false]');
    return !document.querySelector('dialog[open]') && home?.querySelector('h1')?.textContent?.includes('AeroPilot') &&
      ready('.sr-action .aero-cta');
  });
  if(upgrade){
    // Run the same intro, vault, historical finish and denied-location
    // assertions on the signed-in cold launch. Only the tutorial is new.
    let first=true;
    return runPreviewSmoke(bridge,async()=>{
      if(first){first=false;return waitForEntry();}
      await authenticatedHome();
      const distance=await until(()=>ready('.sr-distances [aria-label="100 Meter"]'));
      if(distance.getAttribute('aria-pressed')!=='true')distance.click();
      await until(()=>ready('.sr-action a.aero-cta[href*="distance=100"]'));
      assertOfflineAccount();
      return waitForEntry();
    },checkDeniedLocation);
  }
  await authenticatedHome();
  if(!nativeHapticsAvailable())throw failure();
  if(account==='verify')return marker('account-verify');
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
  (await until(()=>ready('.sr-race-tabs a[href="/routes"]'))).click();
  await marker('account-routes');
  (await until(()=>ready('.aero-dock a[href="/leaderboard"]'))).click();
  await marker('account-rankings');
  // Absence from the board cannot prove privacy. Read the actual setting
  // through the restored account's UI without changing its publication choice.
  const privacy=await until(privacyLink);
  const priorReads=rankingConsentReads();
  privacy.click();
  const back=await until(()=>{
    if(location.pathname+location.search!==privacyPath || location.hash ||
       rankingConsentReads()<=priorReads || document.querySelector('.ranking-consent [role="alert"]'))return null;
    const toggle=ready('.ranking-consent input[type="checkbox"]');
    if(!(toggle instanceof HTMLInputElement) || toggle.checked || toggle.indeterminate ||
       ready('.ranking-consent [role="status"]')?.textContent!=='Privat')return null;
    return ready('.ranking-consent a.aero-cta[href="/leaderboard?distance=60"]');
  });
  assertOfflineAccount();
  back.click();
  await until(()=>rendered('account-rankings','?distance=60'));
  (await until(()=>ready('a[aria-label="Profil"][href="/profile"]'))).click();
  await marker('account-profile');
  const openCreator=async()=>{(await until(()=>ready('.st-entry a[href="/runner"]'))).click();};
  const returnToProfile=async()=>{
    (await until(backToProfile)).click();
    await until(()=>rendered('account-profile'));
  };
  const before=look(accountId);
  await openCreator();
  await until(()=>model(1));
  (await until(()=>ready('.kit-models button:nth-child(2)'))).click();
  await until(()=>model(2));
  if(look(accountId)!==before)throw failure();
  const save=await until(()=>ready('button.aero-cta'));
  if(!save.textContent?.includes('Look speichern'))throw failure();
  save.click();
  await until(()=>JSON.parse(look(accountId)??'null')?.model===1);
  await returnToProfile();
  await openCreator();
  await marker('account-creator');
  await returnToProfile();
  if(look(null)!==originalGuest)throw failure();
  const logout=await supabase.auth.signOut({scope:'local'});
  const after=await supabase.auth.getSession();
  if(logout.error || after.error || after.data.session || await storage.getItem(key)!==null)throw failure();
  await until(()=>!document.querySelector('.st-identity') && !document.body.innerText.includes('AeroPilot'));
  await marker('account-exit');
}
