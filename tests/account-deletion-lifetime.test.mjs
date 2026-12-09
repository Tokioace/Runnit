import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('deletion panel retires old read and submit continuations',()=>{
 const source=readFileSync(new URL('../src/components/profile/AccountDeletionPanel.tsx',import.meta.url),'utf8');
 assert.match(source,/lifetime\.open\(\);\s*const controller = new AbortController\(\);\s*requestController\.current = controller;\s*const current = lifetime\.capture\(\);/);
 assert.match(source,/if \(current\(\)\) setRequest\(value\)/);
 assert.match(source,/if \(pendingRef.current \|\| !isDeletionConfirmation\(confirmation\)\) return;/);
 assert.match(source,/await requestAccountDeletion\(userId, confirmation, controller\.signal\);\s*if \(current\(\)\)/);
 assert.match(source,/lifetime\.close\(\);\s*controller\.abort\(\);/);
});
