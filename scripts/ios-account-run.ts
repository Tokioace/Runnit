// Imported by the disposable, offline simulator source copy only.
import { isBundledIosLocation } from '../src/lib/authRedirect.ts';
import { createNativeAuthStorage } from '../src/lib/nativeAuthStorage.ts';
import { nativeHapticsAvailable } from '../src/lib/nativeHaptics.ts';
import * as sprintGhost from '../src/lib/sprintGhost.ts';
import { supabase, ensureAccountClient, accountAuthTransport } from '../src/lib/supabaseClient.ts';
import { createAuthSessionLifetime } from '../src/lib/authSessionLifetime.ts';
import {isRunnerImage,runnerArtVersion,teamLook,type Look} from '../src/street/motion/settings.ts';
import { runPreviewSmoke, waitForEntry, checkDeniedLocation, verifyUpgrade951 } from '../src/lib/nativePreviewSmoke.ts';
import { assertOfflineAccount, hasFullBoard, rankingConsentReads } from './ios-candidate-transport.ts';

const accountId='00000000-0000-4000-8000-000000000953';
const privacyPath='/profile?classic=1&privacy=ranking&distance=60';
const rankingOptions=()=>ready('.ranking-more:not([open]) > summary');
const privacyLink=()=>ready('.ranking-more[open] .ranking-tools a[href="'+privacyPath+'"]');
const key='sb-runnit-preview-auth-token';
type Bridge=Parameters<typeof runPreviewSmoke>[0];
type Surface='account-verify'|'account-home'|'account-sprint'|'account-routes'|'account-rankings'|'account-profile'|'account-creator'|'account-exit';
const failure=()=>new Error('Offline account evidence unavailable');
const wait=(ms:number)=>new Promise(resolve=>window.setTimeout(resolve,ms));

// Only the Creator may write the fixture. A bare default would also pass
// after losing WebView storage, so save the runner without the visor.
// Expect each team kit independently of the Creator's switchModel implementation.
const personal=teamLook(0,true);
const second=teamLook(1,false);
type Camera='body'|'portrait'|'head';
const sizes={body:[176,376],portrait:[160,160],head:[144,144]} as const;
const cameras=Object.keys(sizes) as Camera[];
const preference=(owner:string|null,field:'runner'|'runnerArt')=>
  localStorage.getItem('runnit:street:v1:'+JSON.stringify([owner,field]));

export function readCreatorEvidence(expected:Look){
  const fields=Object.keys(expected) as (keyof Look)[];
  const same=(value:Look)=>value && Object.keys(value).length===fields.length &&
    fields.every(k=>value[k]===expected[k]);
  for(const owner of [null,'00000000-0000-4000-8000-000000000951','00000000-0000-4000-8000-000000000952']){
    if(preference(owner,'runner')!==null || preference(owner,'runnerArt')!==null)throw failure();
  }
  const raw=preference(accountId,'runnerArt');
  let look:Look, art:Record<Camera,string>&{look:Look}&typeof runnerArtVersion;
  try{
    look=JSON.parse(preference(accountId,'runner')??'null');
    art=JSON.parse(raw??'null');
  }catch{throw failure();}
  if(!same(look)||!same(art?.look))throw failure();
  // This fixture was just saved by the installed Creator. Compatible
  // legacy images cannot prove that the current renderer made the save.
  if(art.rig!==runnerArtVersion.rig||art.materials!==runnerArtVersion.materials)throw failure();
  if(!cameras.every(camera=>isRunnerImage(art[camera])))throw failure();
  return art;
}

async function checkArtwork(expected:Look){
  const art=readCreatorEvidence(expected);
  await Promise.all(cameras.map(async camera=>{
    const image=new Image();
    image.src=art[camera];
    await image.decode();
    const [width,height]=sizes[camera];
    const fullBody=camera==='body'&&image.naturalWidth===352&&image.naturalHeight===752;
    if(!fullBody&&(image.naturalWidth!==width||image.naturalHeight!==height))throw failure();
    // A lost context can encode a valid but fully transparent canvas.
    const probe=document.createElement('canvas');
    probe.width=probe.height=16;
    const ctx=probe.getContext('2d');
    if(!ctx)throw failure();
    ctx.drawImage(image,0,0,16,16);
    if(!ctx.getImageData(0,0,16,16).data.some((v,i)=>i%4===3&&v>128))throw failure();
  }));
  return art;
}

function wearing(camera:'portrait'|'body',art:Record<Camera,string>){
  const root=camera==='portrait'?'.sr-portrait':'.st-plinth';
  const image=document.querySelector<SVGImageElement>(root+' svg[data-view="'+camera+'"] image');
  return image?.href.baseVal===art[camera] && image.getBoundingClientRect().width>0 &&
    getComputedStyle(image).visibility==='visible';
}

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

// A new local training trace in the disposable candidate. The archived
// 75 m finish and its original account are still supplied solely by 951.
const training={timeMs:8000,points:[0,2300,4200,6100,8000].map((ms,i)=>({ms,m:i*15}))};
const trainingKey=()=>sprintGhost.ghostKey(accountId,60,'account');
function requireTraining(){
  if(localStorage.getItem(trainingKey())!==JSON.stringify(training))throw failure();
}

async function inspectTrainingReplay(){
  requireTraining();
  const launch=()=>ready('.sr-race-setup button[aria-label="Ghost-Replay ansehen"]');
  // After restart both controls must remain reachable. Dismissing the
  // destructive choice must return focus and leave the exact trace intact.
  const removal=()=>ready('.sr-race-setup button[aria-label="Lokalen Ghost entfernen"]');
  const remove=await until(removal);
  const bounds=remove.getBoundingClientRect();
  const play=(await until(launch)).getBoundingClientRect();
  if(bounds.width<44 || bounds.height<44 || play.right>bounds.left)throw failure();
  remove.click();
  const prompt='dialog.sr-ghost-confirm[open]';
  const cancel=await until(()=>ready(prompt+' button:first-child:focus'));
  if(cancel.textContent!=='Abbrechen' || !ready(prompt+' button:last-child') ||
     !document.querySelector(prompt+' b')?.textContent?.includes('60 m'))throw failure();
  cancel.click();
  await until(()=>!document.querySelector(prompt) && removal()?.matches(':focus'));
  requireTraining();
  (await until(launch)).click();
  const modal='dialog[open][aria-label="Ghost-Replay"]';
  const button=(name:string)=>ready(modal+' button[aria-label="'+name+'"]');
  const value=(name:string)=>document.querySelector<HTMLInputElement>(modal+' input[aria-label="'+name+'"]')?.valueAsNumber;
  const position=(index:number,pace:string)=>until(()=>{
    const speed=button('Wiedergabetempo');
    const {m,ms}=training.points[index];
    return speed?.textContent===pace && button('Replay starten') &&
      value('Zeit im Replay')===ms && value('Streckenposition im Replay')===m ? speed : null;
  });
  const jump=async(index:number)=>{
    (await until(()=>ready(modal+' .st-cuts button:nth-child('+(index+1)+')'))).click();
  };
  await position(0,'1×');
  await jump(1);
  for(const pace of ['1×','2×','5×','0,5×'])(await position(1,pace)).click();
  await position(1,'0,25×');
  await jump(2);
  (await position(2,'0,25×')).click();
  await position(2,'1×');
  await jump(4);
  await position(4,'1×');
  (await until(()=>button('Replay schließen'))).click();
  await until(()=>!document.querySelector(modal) && launch()?.matches(':focus'));
  requireTraining();
  assertOfflineAccount();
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
  const backToProfile=()=>ready('a[aria-label="Zurück zum Profil"][href="/profile"]');
  const model=(index:1|2)=>ready('.kit-models button:nth-child('+index+')[aria-pressed=true]');
  const active=(field:'accent'|'accessory',label:string)=>
    ready('.kit-samples[data-section="'+field+'"] button[aria-label="'+label+'"][aria-pressed=true]');
  const team=(name:'Zak'|'Zoe')=>{
    const preview=document.querySelector('canvas.kit-canvas[data-team="'+name+'"][tabindex="0"]');
    const box=preview?.getBoundingClientRect();
    return !!model(name==='Zak'?1:2) && !!ready('.kit-spin') && !!preview &&
      getComputedStyle(preview).visibility==='visible' && !!box && box.width>0 && box.height>0;
  };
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
        !board.textContent?.includes('AeroPilot') && !!rankingOptions() &&
        board.querySelectorAll('.ranking-tools a').length===4 &&
        !!ready('.soc-results a.soc-board-lock[href="'+privacyPath+'"]');
    }
    if(surface==='account-creator'){
      return location.pathname==='/runner' && !!backToProfile() && team('Zoe') &&
        !!active('accent','Pink') && !!ready('button.aero-cta') &&
        readCreatorEvidence(second).look.model===1;
    }
    const profile=document.querySelector('[data-profile=member]');
    return location.pathname==='/profile' && !!ready('.st-identity a.aero-cta') && !!profile &&
      profile.querySelector('.st-identity h1')?.textContent?.includes('AeroPilot') &&
      profile.querySelector('.st-records dt')?.textContent==='Bestzeit · 60 m' &&
      profile.querySelector('.st-records dd')?.textContent==='8,12 s' &&
      profile.querySelectorAll('.st-last a').length===1 &&
      profile.querySelector('.st-last a strong')?.textContent==='8,12 s' &&
      !/Archiv|75\s*m|12,34 s/i.test(profile.textContent??'') &&
      !profile.querySelector('a[href*="distance=75"]');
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
  if(!await ensureAccountClient())throw failure();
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
  const openCreator=async()=>{
    (await until(()=>ready('.st-entry a[href="/runner"]'))).click();
    await until(()=>ready('.kit-spin'));
  };
  const returnToProfile=async()=>{
    (await until(backToProfile)).click();
    await until(()=>rendered('account-profile'));
  };
  const visor=async(on:boolean)=>{
    await until(()=>team('Zak') && active('accent','Cyan'));
    (await until(()=>ready('.kit-options button:nth-child(7)'))).click();
    await until(()=>active('accessory',on?'Ohne':'Visier'));
    (await until(()=>ready('.kit-current button[aria-label="'+(on?'Vorige':'Nächste')+' Variante"]'))).click();
    await until(()=>team('Zak') && active('accessory',on?'Visier':'Ohne'));
  };
  const saveCreator=async(expected:Look)=>{
    const save=await until(()=>ready('button.aero-cta'));
    if(!save.textContent?.includes('Look speichern'))throw failure();
    save.click();
    return checkArtwork(expected);
  };
  if(account==='verify'){
    // The previous launch selected 100 m. Enter the same 60 m profile
    // used by the history checks, independent of this tab's initial choice.
    (await until(()=>ready('.sr-distances [aria-label="60 Meter"]'))).click();
    await until(()=>rendered('account-home'));
    (await until(()=>ready('.sr-portrait[href="/profile"]'))).click();
    await until(()=>rendered('account-profile'));
    await openCreator();
    await visor(false);
    if(preference(accountId,'runner')!==null||preference(accountId,'runnerArt')!==null)throw failure();
    const art=await saveCreator(personal);
    await returnToProfile();
    await until(()=>wearing('body',art));
    (await until(()=>ready('.st-sign a[href="/home"]'))).click();
    await authenticatedHome();
    await until(()=>wearing('portrait',art));
    // Fail closed even for a malformed pre-existing record.
    if(localStorage.getItem(trainingKey())!==null ||
       !sprintGhost.keepSprintGhost(accountId,60,training,'account'))throw failure();
    requireTraining();
    return marker('account-verify');
  }
  // A separate process must already have the same outfit and render it
  // before any Creator navigation could regenerate missing images.
  const prior=await checkArtwork(personal);
  await until(()=>wearing('portrait',prior));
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
  await inspectTrainingReplay();
  (await until(()=>ready('.sr-race-tabs a[href="/routes"]'))).click();
  await marker('account-routes');
  (await until(()=>ready('.aero-dock a[href="/leaderboard"]'))).click();
  await marker('account-rankings');
  // Absence from the board cannot prove privacy. Read the actual setting
  // through the restored account's UI without changing its publication choice.
  (await until(rankingOptions)).click();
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
  await until(()=>wearing('body',prior));
  await marker('account-profile');
  await openCreator();
  await visor(true);
  (await until(()=>ready('.kit-models button:nth-child(2)'))).click();
  await until(()=>team('Zoe') && active('accessory','Visier'));
  const unsaved=readCreatorEvidence(personal);
  if(cameras.some(camera=>unsaved[camera]!==prior[camera]))throw failure();
  const changed=await saveCreator(second);
  if(cameras.some(camera=>changed[camera]===prior[camera]))throw failure();
  await returnToProfile();
  await until(()=>wearing('body',changed));
  await openCreator();
  await marker('account-creator');
  await returnToProfile();
  await until(()=>wearing('body',changed));
  const lifetime=createAuthSessionLifetime();
  const logout=await accountAuthTransport.run(accountId,lifetime.update(restored),assertOfflineAccount,
    ()=>supabase.auth.signOut({scope:'local'}),'logout-local').finally(()=>lifetime.close());
  const after=await supabase.auth.getSession();
  if(logout.error || after.error || after.data.session || await storage.getItem(key)!==null)throw failure();
  await until(()=>!document.querySelector('.st-identity') && !document.body.innerText.includes('AeroPilot'));
  const retained=readCreatorEvidence(second);
  if(cameras.some(camera=>retained[camera]!==changed[camera])||
     document.querySelector('svg[data-view] image[href^="data:"]'))throw failure();
  await marker('account-exit');
}
