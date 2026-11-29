import test from 'node:test';
import assert from 'node:assert/strict';
import { swipeDestination } from '../src/lib/tabSwipe.ts';
test('main tab swipes follow dock order without wrapping',()=>{
 assert.equal(swipeDestination('/home',375,-150,0,200),'/map');
 assert.equal(swipeDestination('/stats',375,150,0,200),'/map');
 assert.equal(swipeDestination('/profile',375,-200,0,100),null);
 assert.equal(swipeDestination('/home',375,200,0,100),null);
 assert.equal(swipeDestination('/ghost-run',375,-350,0,100),null);
});
test('map accepts only long fast horizontal single gesture geometry',()=>{
 assert.equal(swipeDestination('/map',375,-300,20,200),'/stats');
 assert.equal(swipeDestination('/map',375,300,20,200),'/home');
 for(const [x,y,t] of [[-250,0,100],[-300,0,500],[-300,120,100],[-300,0,0],[-300,0,NaN]]) assert.equal(swipeDestination('/map',375,x,y,t),null);
});

import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('swipe arrival is bounded, native-only and respects reduced motion without moving fixed geometry',()=>{
 const hook=read('src/hooks/useTabSwipe.ts');
 const app=read('src/App.tsx');
 const css=read('src/styles/runnitMaster.css');
 assert.match(app,/ref=\{tabRootRef\}/);
 assert.match(hook,/pending\?\.destination !== path/);
 assert.match(hook,/setTimeout\(clear, 240\)/);
 assert.match(hook,/clearTimeout\(timer\)/);
 assert.match(css,/prefers-reduced-motion: no-preference/);
 const animation=css.slice(css.indexOf('/* Swipe arrival:'));
 assert.match(animation,/animation: runnit-tab-arrive 180ms ease-out/);
 assert.doesNotMatch(animation.replace(/\/\*[\s\S]*?\*\//g,''),/transform:|position:|pointer-events:/);
});
