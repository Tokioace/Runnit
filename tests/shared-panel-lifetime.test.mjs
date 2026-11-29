import test from 'node:test';
import assert from 'node:assert/strict';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
test('shared panel lifetime invalidates retired continuations even after reopening',()=>{
 const lifetime=createMeasurementLifetime();
 lifetime.open();
 const old=lifetime.capture();
 assert.equal(old(),true);
 lifetime.close();
 assert.equal(old(),false);
 lifetime.open();
 assert.equal(old(),false);
 assert.equal(lifetime.capture()(),true);
});
