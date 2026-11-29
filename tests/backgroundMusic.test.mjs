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
  assert.match(profile,/pane === 'account' && <AudioSettings \/>/);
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
