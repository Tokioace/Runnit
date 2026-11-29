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

test('background soundtrack defaults to 20 percent without overriding saved preferences',()=>{
  const music=read('src/lib/backgroundMusic.ts');
  assert.match(music,/let volume = 0\.2;/);
  assert.match(music,/localStorage\.getItem\('runnit:music-volume'\)/);
});
