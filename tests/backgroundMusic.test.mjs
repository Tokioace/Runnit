import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const read = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8');
test('one bundled soundtrack and one shared race music lifecycle',()=>{
  assert.ok(existsSync(new URL('../public/system-rock.mp3',import.meta.url)));
  const app=read('src/App.tsx'), music=read('src/lib/backgroundMusic.ts');
  assert.match(app,/useEffect\(\(\) => mountBackgroundMusic\(\), \[\]\)/);
  assert.match(music,/element\.loop = true/);
  assert.match(music,/FADE_OUT_SECONDS = 2/);
  assert.match(music,/FADE_IN_SECONDS = 3/);
  assert.match(music,/phase\(\) === 'running'/);
  assert.match(music,/player\?\.pause\(\)/);
  assert.doesNotMatch(music,/currentTime\s*=/);
  assert.match(music,/visibilitychange/);
  assert.match(music,/sharedRaceAudioContext/);
  for(const screen of ['MapScreen','GhostRunScreen']) assert.match(read('src/screens/'+screen+'.tsx'),/useRaceMusic\(/);
});
test('countdown schedules all ten warning tones and preserves the GO scheduler',()=>{
  const s=read('src/lib/arcadeRaceAudio.ts');
  const tones=s.match(/for \(const \[remaining, frequency\] of \[(.*?)\] as const\)/)?.[1];
  assert.ok(tones);
  assert.deepEqual([...tones.matchAll(/\[(\d+), \d+\]/g)].map(m=>Number(m[1])),[10,9,8,7,6,5,4,3,2,1]);
  assert.match(s,/if \(delay < -0\.08\) continue/);
  assert.match(s,/preserveGo/);
});

test('background soundtrack defaults to 2 percent with a new beta preference key',()=>{
  const music=read('src/lib/backgroundMusic.ts');
  assert.match(music,/let volume = 0\.02;/);
  assert.match(music,/const VOLUME_KEY = 'runnit:music-volume-v2'/);
  assert.match(music,/localStorage\.getItem\(VOLUME_KEY\)/);
  assert.match(music,/localStorage\.setItem\(VOLUME_KEY, String\(volume\)\)/);
});

test('soundtrack attempts autoplay at mount and retains gesture fallback and fade-in',()=>{
  const music=read('src/lib/backgroundMusic.ts');
  const mount=music.slice(music.indexOf('export function mountBackgroundMusic'),music.indexOf('export function setRaceMusicPhase'));
  assert.match(mount,/window\.addEventListener\('pagehide', stopNow\);[\s\S]*?activate\(\);/);
  assert.match(mount,/document\.addEventListener\('click', activate, true\)/);
  assert.match(music,/node\.gain\.value = 0/);
  assert.match(music,/if \(mayPlay\(\)\) setGain\(volume, FADE_IN_SECONDS\)/);
  assert.match(music,/if \(ramp\.to !== volume\) setGain\(volume, FADE_IN_SECONDS\)/);
});

test('profile gear opens sound settings and music slider is visible only when enabled',()=>{
  const profile=read('src/screens/ProfileScreen.tsx');
  const settings=read('src/components/ui/AudioSettings.tsx');
  assert.match(profile,/onClick=\{\(\) => open\('account'\)\} aria-label="Kontoeinstellungen öffnen"/);
  assert.match(profile,/pane === 'account' && <details className="rp-account-audio">\s*<summary>[^\n]+<\/summary>\s*<AudioSettings \/>\s*<\/details>/);
  assert.match(settings,/checked=\{music.enabled\}/);
  assert.match(settings,/music.enabled && <label>Musiklautstärke/);
  assert.match(settings,/step="1" value=\{Math.round\(music.volume \* 100\)\}/);
});

test('native and WebKit game audio use ambient system mute policy',()=>{
  const native=read('native/ios-preview/RunnitSessionVault.swift');
  const audio=read('src/lib/arcadeRaceAudio.ts');
  assert.match(native,/AVAudioSession\.sharedInstance\(\)\.setCategory\(\.ambient, mode: \.default\)/);
  assert.match(audio,/session\.type = 'ambient'/);
  assert.match(audio,/function sharedRaceAudioContext\(\)[\s\S]*?respectSystemSilentMode\(\);/);
  assert.doesNotMatch(audio,/session\.type = 'playback'/);
  assert.match(read('src/lib/backgroundMusic.ts'),/sharedRaceAudioContext\(\)/);
});

/** Execute the actual music lifecycle with simulated Web Audio and media.
 * No audible output or physical mute-switch assertion is made here. */
function musicHarness(deferred=false) {
 const source=read('src/lib/backgroundMusic.ts');
 const js=source.replace(/^import[^\n]+\n/m,'')
  .replace(/^type RaceMusicPhase[^\n]+\n/m,'')
  .replace('new Map<symbol, RaceMusicPhase>()','new Map()')
  .replace(/: (HTMLAudioElement|GainNode|AudioContext) \| null/g,'')
  .replace(': ReturnType<typeof setTimeout> | undefined','')
  .replace(': object | null','')
  .replace('owner: symbol, next: RaceMusicPhase','owner, next')
  .replace(': RaceMusicPhase','').replace(': number, duration: number',', duration')
  .replace('owner: symbol','owner').replace('next: { enabled: boolean; volume: number }','next')
  .replaceAll('export function','function');
 const events=()=>{const handlers=new Map();return {handlers,addEventListener:(n,f)=>handlers.set(n,f),removeEventListener:n=>handlers.delete(n),fire:n=>handlers.get(n)?.()};};
 const doc={...events(),visibilityState:'visible'},win=events(),players=[],contexts=[];
 let current,ambientCalls=0;
 const makeContext=()=>{
  const ctx={state:'running',currentTime:0,resumes:0,rejectResume:false,destination:{},
   resume(){this.resumes++;if(this.rejectResume)return Promise.reject(Error('gesture required'));this.state='running';return Promise.resolve();},
   createGain(){return {gain:{value:0,cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(){}},connect(){return this;}};},
   createMediaElementSource(){return {connect(n){return n;}};}};
  contexts.push(ctx);return ctx;
 };
 const shared=()=>{ambientCalls++;if(!current||current.state==='closed')current=makeContext();return current;};
 class Media {
  constructor(src){this.src=src;this.paused=true;this.plays=0;this.attempts=[];players.push(this);}
  play(){this.plays++;this.paused=false;if(!deferred)return Promise.resolve();return new Promise((resolve,reject)=>this.attempts.push({resolve,reject}));}
  pause(){this.paused=true;}
 }
 const api=new Function('sharedRaceAudioContext','document','window','Audio','localStorage','setTimeout','clearTimeout',js+'return {mountBackgroundMusic,setRaceMusicPhase,releaseRaceMusic,setMusicPreferences};')(shared,doc,win,Media,{getItem:()=>null,setItem(){}},()=>1,()=>{});
 return {api,doc,win,players,contexts,get ambientCalls(){return ambientCalls;}};
}
const settleMusic=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};

test('cold launch and intro suppress menu playback until Home, while a race keeps priority',async()=>{
 const app=read('src/App.tsx');
 const phase=new Function('location','opening','auth','useRaceMusic',
  app.slice(app.indexOf('const signedIn ='),app.indexOf('useEffect(() => streetSound')).replace('useRaceMusic(', 'return useRaceMusic('));
 const music=(pathname,current=true,loadError=false)=>phase(new URL(pathname,'https://test.invalid'),{current},{loadError},value=>value);
 for(const path of ['/home','/races','/?classic=1','/#recovery']) assert.equal(music(path),'menu');
 assert.equal(music('/',false),'menu');
 assert.equal(music('/',true,true),'menu');
 const h=musicHarness(),shell=Symbol(),race=Symbol();
 // The shell sets the phase in a layout effect before the passive music mount.
 h.api.setRaceMusicPhase(shell,music('/'));
 const unmount=h.api.mountBackgroundMusic();
 h.api.setRaceMusicPhase(shell,music('/intro',false));
 h.doc.fire('touchend');
 h.win.fire('pageshow');
 assert.equal(h.players.length,0);
 h.api.setRaceMusicPhase(shell,music('/home',false));
 await settleMusic();
 assert.equal(h.players.length,1);
 assert.equal(h.players[0].plays,1);
 h.api.setRaceMusicPhase(race,'running');
 h.doc.fire('click');
 assert.equal(h.players[0].paused,true);
 assert.equal(h.players[0].plays,1);
 unmount();
});

test('menu return, foreground and preference enable resume suspended audio without another tap',async()=>{
 const h=musicHarness(),unmount=h.api.mountBackgroundMusic();await settleMusic();
 const c=h.contexts[0],player=h.players[0],owner=Symbol();
 h.api.setRaceMusicPhase(owner,'running');c.state='suspended';
 h.doc.visibilityState='hidden';h.doc.fire('visibilitychange');
 h.api.releaseRaceMusic(owner);
 assert.equal(c.resumes,0);assert.equal(player.paused,true);
 h.doc.visibilityState='visible';h.doc.fire('visibilitychange');await settleMusic();
 assert.equal(c.resumes,1);assert.equal(player.paused,false);
 h.api.setRaceMusicPhase(owner,'running');c.state='suspended';
 h.api.releaseRaceMusic(owner);await settleMusic();
 assert.equal(c.resumes,2);assert.equal(player.paused,false);
 c.state='interrupted';h.win.fire('pageshow');await settleMusic();
 assert.equal(c.resumes,3);assert.equal(h.players.length,1);
 h.api.setMusicPreferences({enabled:false,volume:.02});c.state='suspended';
 h.win.fire('pageshow');assert.equal(c.resumes,3);
 h.api.setMusicPreferences({enabled:true,volume:.02});await settleMusic();
 assert.equal(c.resumes,4);assert.equal(h.players.length,1);
 unmount();assert.equal(player.paused,true);assert.equal(h.win.handlers.has('pageshow'),false);
});

test('gesture retries failed audio resume and a closed context rebuilds only the retired graph',async()=>{
 const h=musicHarness(),unmount=h.api.mountBackgroundMusic();await settleMusic();
 const c=h.contexts[0],old=h.players[0];
 c.state='suspended';c.rejectResume=true;h.win.fire('pageshow');await settleMusic();
 assert.equal(c.resumes,1);assert.equal(c.state,'suspended');assert.equal(old.paused,false);
 c.rejectResume=false;h.doc.fire('click');await settleMusic();
 assert.equal(c.resumes,2);assert.equal(c.state,'running');
 c.state='closed';h.win.fire('pageshow');await settleMusic();
 assert.equal(h.contexts.length,2);assert.equal(h.players.length,2);
 assert.equal(old.paused,true);assert.equal(h.players[1].paused,false);
 h.win.fire('pageshow');await settleMusic();assert.equal(h.players.length,2);
 unmount();
});


test('native media services reset restores the original ambient policy without activating playback',()=>{
 const native=read('native/ios-preview/RunnitSessionVault.swift');
 const controller=native.slice(native.indexOf('final class RunnitBridgeViewController'),native.indexOf('@objc(RunnitSessionVault)'));
 const configure=controller.slice(controller.indexOf('private func configureAmbientAudio()'),controller.indexOf('@objc private func mediaServicesWereReset'));
 const reset=controller.slice(controller.indexOf('@objc private func mediaServicesWereReset'),controller.indexOf('override func capacitorDidLoad()'));
 const load=controller.slice(controller.indexOf('override func capacitorDidLoad()'),controller.indexOf('deinit {'));
 const cleanup=controller.slice(controller.indexOf('deinit {'));
 assert.match(configure,/setCategory\(\.ambient, mode: \.default\)/);
 assert.equal((controller.match(/\.setCategory\(/g)||[]).length,1);
 assert.match(configure,/catch \{/);
 assert.match(reset,/configureAmbientAudio\(\)/);
 assert.match(load,/center\.removeObserver\(self, name: AVAudioSession\.mediaServicesWereResetNotification, object: nil\)[\s\S]*?center\.addObserver\(self, selector: #selector\(mediaServicesWereReset\(_:\)\),\s*name: AVAudioSession\.mediaServicesWereResetNotification, object: nil\)[\s\S]*?configureAmbientAudio\(\)/);
 assert.match(cleanup,/NotificationCenter\.default\.removeObserver\(self, name: AVAudioSession\.mediaServicesWereResetNotification, object: nil\)/);
 assert.doesNotMatch(controller,/\.setActive\(|\.play\(|\.playback\b|\.playAndRecord\b/);
 assert.match(load,/registerPluginInstance\(RunnitSessionVault\(\)\)/);
 assert.match(load,/registerPluginInstance\(RunnitSensorProbe\(\)\)/);
});


test('retired playback promise cannot block or stop a newer menu attempt',async()=>{
 for(const boundary of ['preference','race','visibility','remount','closed']){
  const h=musicHarness(true);let unmount=h.api.mountBackgroundMusic();
  const old=h.players[0],owner=Symbol(),previous=old.attempts[0];
  assert.equal(old.plays,1);
  if(boundary==='preference'){
   h.api.setMusicPreferences({enabled:false,volume:.02});
   h.api.setMusicPreferences({enabled:true,volume:.02});
  }else if(boundary==='race'){
   h.api.setRaceMusicPhase(owner,'running');h.api.releaseRaceMusic(owner);
  }else if(boundary==='visibility'){
   h.doc.visibilityState='hidden';h.doc.fire('visibilitychange');
   h.doc.visibilityState='visible';h.doc.fire('visibilitychange');
  }else if(boundary==='remount'){
   unmount();unmount=h.api.mountBackgroundMusic();
  }else{
   h.contexts[0].state='closed';h.win.fire('pageshow');
  }
  const current=h.players.at(-1),attempt=current.attempts.at(-1);
  assert.notEqual(attempt,previous);assert.equal(current.paused,false);
  previous.reject(Error('retired play aborted'));await settleMusic();
  assert.equal(current.paused,false);
  const plays=current.plays;h.doc.fire('click');assert.equal(current.plays,plays);
  attempt.resolve();await settleMusic();assert.equal(current.paused,false);
  unmount();assert.equal(current.paused,true);
 }
});

test('late success cannot release a newer pending attempt; a current failure still allows gesture retry',async()=>{
 const h=musicHarness(true),unmount=h.api.mountBackgroundMusic(),player=h.players[0];
 const first=player.attempts[0];h.api.setMusicPreferences({enabled:false,volume:.02});
 h.api.setMusicPreferences({enabled:true,volume:.02});const second=player.attempts[1];
 first.resolve();await settleMusic();
 // The player can report paused before its current promise settles.
 player.paused=true;h.doc.fire('click');assert.equal(player.plays,2);
 second.reject(Error('actual playback failure'));await settleMusic();assert.equal(player.paused,true);
 h.doc.fire('click');assert.equal(player.plays,3);player.attempts[2].resolve();await settleMusic();
 assert.equal(player.paused,false);unmount();
});
