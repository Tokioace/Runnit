import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createNativeProbe} from '../src/lib/nativeSensorProbe.ts';
test('passive start opts out of permission prompt while manual start stays interactive',async()=>{
 const calls=[];
 const probe=createNativeProbe({nativePromise:async(...args)=>{calls.push(args);return {status:'permission-denied'};}});
 await probe.start('passive');await probe.start();
 assert.deepEqual(calls,[['RunnitSensorProbe','startProbe',{permissionMode:'passive'}],['RunnitSensorProbe','startProbe',{}]]);
});
test('native passive guard precedes permission request and Ghost uses it',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const screen=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 assert.match(swift,/case \.notDetermined:\s*if call\.getString\("permissionMode"\) == "passive" \{\s*call\.resolve\(\["status": "permission-denied"\]\); return\s*\}\s*self\.gps\.requestWhenInUseAuthorization\(\)/);
 assert.match(screen,/start: \(\) => probe\.start\('passive', true\)/);
});

test('orientation capture is opt-in and does not change legacy start requests',async()=>{
 const calls=[];
 const probe=createNativeProbe({nativePromise:async(...args)=>{calls.push(args);return {status:'permission-denied'};}});
 await probe.start('passive',true);await probe.start('passive');await probe.start();
 assert.deepEqual(calls,[['RunnitSensorProbe','startProbe',{permissionMode:'passive',orientationTrace:'local-export'}],['RunnitSensorProbe','startProbe',{permissionMode:'passive'}],['RunnitSensorProbe','startProbe',{}]]);
});
