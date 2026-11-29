import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasUniqueOwnedHistoryRows,hasValidGhostHistoryMeasurements} from '../src/lib/runnerHistory.ts';
test('ghost screen shares private history validation and preserves previous snapshot on invalid data',()=>{
 const s=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 assert.match(s,/if \(!hasUniqueOwnedHistoryRows\(data, 'id', user.id\) \|\| !hasValidGhostHistoryMeasurements\(data\)\) return null;\s*return data as SavedRun\[\];/);
 const row={id:'a',user_id:'u',created_at:'2026-11-29T10:00:00Z',target_distance_m:50,run_state:'finished',elapsed_ms:8000,steps_count:25,observed_distance_m:50};
 const valid=rows=>hasUniqueOwnedHistoryRows(rows,'id','u')&&hasValidGhostHistoryMeasurements(rows);
 assert.equal(valid([row]),true);
 assert.equal(valid([{...row,run_state:'stopped',elapsed_ms:null}]),true);
 for(const rows of [[row,row],[{...row,user_id:'other'}],[{...row,elapsed_ms:0}],[{...row,steps_count:-1}],[{...row,observed_distance_m:10000}],[{...row,target_distance_m:60}],[{...row,created_at:'invalid'}]])assert.equal(valid(rows),false);
});
