import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
test('deletion panel retires old read and submit continuations',()=>{
 const lifetime=createMeasurementLifetime();lifetime.open();
 const old=lifetime.capture();lifetime.close();lifetime.open();
 assert.equal(old(),false);
 const source=readFileSync(new URL('../src/components/profile/AccountDeletionPanel.tsx',import.meta.url),'utf8');
 assert.match(source,/lifetime.open\(\);\s*const current = lifetime.capture\(\);/);
 assert.match(source,/if \(current\(\)\) setRequest\(value\)/);
 assert.match(source,/if \(pendingRef.current \|\| !isDeletionConfirmation\(confirmation\)\) return;/);
 assert.match(source,/await requestAccountDeletion\(userId, confirmation\);\s*if \(current\(\)\)/);
 assert.match(source,/lifetime.close\(\)/);
});
