import {createNativeAuthStorage} from './nativeAuthStorage.ts';
import {isBundledIosLocation} from './authRedirect.ts';

type Bridge = Parameters<typeof createNativeAuthStorage>[0];
const key='sb-runnit-preview-smoke-auth-token';
const payload='synthetic-simulator-smoke-v1';

type Surface = 'intro'|'home';
type Entry = {surface:Surface; action:HTMLElement};
const backgrounds={intro:'/street/intro-hero.webp',home:'/street/velocity.webp'};

function visible(view:Window, element:HTMLElement,minOpacity=.95):boolean {
 for(let node:HTMLElement|null=element;node;node=node.parentElement){
   const css=view.getComputedStyle(node);
   if(css.display==='none'||css.visibility!=='visible'||Number(css.opacity)<(node===element?minOpacity:.95))return false;
 }
 const r=element.getBoundingClientRect();
 return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=view.innerHeight&&r.left>=0&&r.right<=view.innerWidth;
}

// Inspect the actual lazy route, including its artwork and the hit-tested CTA.
// Never copy text, URLs from the page, or account details into the marker.
export function streetEntry(view:Window):Entry|null{
 const doc=view.document;
 if(doc.visibilityState!=='visible'||doc.fonts.status!=='loaded'||
    doc.documentElement.scrollWidth>view.innerWidth||view.location.search||view.location.hash)return null;
 const intro=view.location.pathname==='/intro';
 if(!intro&&view.location.pathname!=='/home')return null;
 const surface=intro?'intro':'home';
 const root=doc.querySelector<HTMLElement>(intro?'main.run-film.shot-8':'main.sr-home');
 if(!root)return null;
 const art=intro?root.querySelector<HTMLElement>('.run-print'):root;
 const logo=root.querySelector<HTMLImageElement>(intro?'img.run-logo':'.sr-wordmark img');
 const action=root.querySelector<HTMLElement>(intro?'button.run-start':'.sr-action a.aero-cta[href^="/races?"]');
 if(!art||!view.getComputedStyle(art).backgroundImage.includes(backgrounds[surface])||
    !logo||logo.getAttribute('src')!=='/street/wordmark.svg'||!logo.complete||
    !logo.naturalWidth||!logo.naturalHeight||!visible(view,logo)||
    !action||action.matches(':disabled,[aria-disabled=true]')||!visible(view,action))return null;
 if(!intro) {
   const distances=Array.from(root.querySelectorAll('.sr-distances button'),b=>b.getAttribute('aria-label'));
   if(distances.join(',')!=='50 Meter,60 Meter,100 Meter')return null;
 }
 const r=action.getBoundingClientRect();
 if(r.width<40||r.height<40||!action.contains(doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))return null;
 return {surface,action};
}

async function waitForEntry():Promise<Entry>{
 const deadline=performance.now()+40000;
 let previous:Entry|null=null,frames=0;
 const image=new Image();
 while(performance.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,150));
   const entry=streetEntry(window);
   if(!entry){previous=null;continue;}
   if(previous?.action!==entry.action||previous.surface!==entry.surface){
     previous=entry;
     frames=0;
     image.src=backgrounds[entry.surface];
   }
   if(image.complete&&image.naturalWidth&&image.naturalHeight&&++frames>=3)return entry;
 }
 throw new Error('Missing visible Street entry');
}

// Inspect the existing local diagnostic. A blocked button, a pending prompt,
// a started probe or an unrelated GPS error cannot stand in for a denial.
export function sensorEntry(view:Window,denied:boolean):HTMLButtonElement|null{
 const doc=view.document;
 if(view.location.href!=='capacitor://localhost/native-sensors'||doc.visibilityState!=='visible'||
    doc.fonts.status!=='loaded'||doc.documentElement.scrollWidth>view.innerWidth)return null;
 const root=doc.querySelector('main');
 if(!root||root.querySelector('h1')?.textContent!=='Native Sensor-Diagnose'||
    root.querySelector('input,select,section,dl'))return null;
 const buttons=root.querySelectorAll('button');
 const [start,stop]=Array.from(buttons);
 const notice=root.querySelector<HTMLElement>('p[role="status"]');
 const expected=denied?'Standortzugriff verweigert. Bitte iOS-Einstellungen prüfen.':
   'Bereit für einen lokalen 30-Sekunden-Sensortest.';
 if(buttons.length!==2||start.textContent!=='Sensortest starten'||start.disabled||!visible(view,start)||
    // NativeSensorScreen deliberately dims just the inactive stop control.
    stop.textContent!=='Beenden'||!stop.disabled||!visible(view,stop,.5)||
    !notice||notice.textContent!==expected||!visible(view,notice))return null;
 const r=start.getBoundingClientRect();
 return r.width>=40&&r.height>=40&&start.contains(doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2))?start:null;
}

async function waitForSensor(denied:boolean):Promise<HTMLButtonElement>{
 const deadline=performance.now()+15000;
 let previous:HTMLButtonElement|null=null;
 while(performance.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,150));
   const start=sensorEntry(window,denied);
   if(start&&start===previous)return start;
   previous=start;
 }
 throw new Error('Missing visible simulator sensor state');
}

async function checkDeniedLocation():Promise<void>{
 if(streetEntry(window)?.surface!=='home')throw new Error('Home disappeared');
 // Use the existing BrowserRouter without restarting Auth or adding a
 // production navigation link. This route is local and accessible as guest.
 window.history.replaceState(window.history.state,'','/native-sensors');
 window.dispatchEvent(new PopStateEvent('popstate',{state:window.history.state}));
 const start=await waitForSensor(false);
 if(sensorEntry(window,false)!==start)throw new Error('Sensor screen changed');
 start.click();
 await waitForSensor(true);
}

/** No permissions requested. The native nonce check precedes all UI work. */
export async function runPreviewSmoke(bridge:NonNullable<Bridge>,probe=waitForEntry,offlineCheck?:()=>Promise<void>):Promise<void>{
 const ping=await bridge.nativePromise('RunnitSensorProbe','previewPing',{});
 if(!ping||typeof ping!=='object'||!('ready' in ping)||ping.ready!==true)
   throw new Error('Preview sensor bridge not ready');
 const storage=createNativeAuthStorage(bridge);
 try{
   await storage.setItem(key,payload);
   if(await storage.getItem(key)!==payload)throw new Error('Preview vault read mismatch');
 }finally{
   await storage.removeItem(key);
 }
 if(await storage.getItem(key)!==null)throw new Error('Preview vault removal mismatch');
 const entry=await probe();
 if(entry.surface==='intro'){
   // Swift resolves only after the simulator has saved the intro screenshot.
   await bridge.nativePromise('RunnitSessionVault','previewSmokeComplete',{surface:'intro'});
   if(!entry.action.isConnected)throw new Error('Intro disappeared');
   entry.action.click();
   if((await probe()).surface!=='home')throw new Error('Start did not open Home');
 }else if(entry.surface!=='home')throw new Error('Unexpected preview surface');
 const home=await bridge.nativePromise('RunnitSessionVault','previewSmokeComplete',{surface:'home'});
 if(home&&typeof home==='object'&&'checkDeniedLocation' in home&&home.checkDeniedLocation===true){
   if(!offlineCheck)throw new Error('Offline simulator required');
   await offlineCheck();
   await bridge.nativePromise('RunnitSessionVault','previewSmokeComplete',{surface:'denied'});
 }
}
export function shouldRunPreviewSmoke(enabled:unknown,href:string):boolean{
 return enabled==='true'&&isBundledIosLocation(href);
}
let attempted=false;
export function maybeRunPreviewSmoke(enabled:unknown):void{
 if(attempted||typeof window==='undefined'||!shouldRunPreviewSmoke(enabled,window.location.href))return;
 const bridge=(window as Window & {Capacitor?:Bridge}).Capacitor;
 if(!bridge||typeof bridge.nativePromise!=='function')return;
 attempted=true;
 // Deliberately do not log tokens, errors or private data. Missing marker fails CI.
 const offline=import.meta.env.VITE_SUPABASE_URL==='https://runnit-preview.invalid'&&
   import.meta.env.VITE_SUPABASE_ANON_KEY==='preview-not-a-real-key';
 void runPreviewSmoke(bridge,waitForEntry,offline?checkDeniedLocation:undefined).catch(()=>{});
}
