import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/HomeScreen.tsx',import.meta.url),'utf8');
test('both launch artwork instances permit asynchronous decoding',()=>{
 const images=[...source.matchAll(/<img\b[\s\S]*?\/>/g)].map(m=>m[0]);
 assert.equal(images.length,2);
 for(const image of images){assert.ok(image.includes('src="/runnit-launch-portrait.avif"'));assert.ok(image.includes('decoding="async"'));}
 assert.ok(images[1].includes('fetchPriority="high"'));
});
