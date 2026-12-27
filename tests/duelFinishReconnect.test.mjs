import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateDuelResultRows} from '../src/lib/duelOutcome.ts';
import {createFinishRefresh} from '../src/lib/finishRefresh.ts';
const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
test('reconnect refreshes result reads immediately and unregisters with the screen',()=>{
 assert.match(source,/const onVisible = \(\) => \{ if \(document.visibilityState === 'visible'\) void refresh\(true\); \};/);
 assert.match(source,/const stopVisibleRefresh = subscribeVisibleRefresh\(onVisible, window, document, \{\s*pageRestore: true,\s*onSuspend\(\)/);
 assert.match(source,/active = false;\s*request.close\(\);[\s\S]*?stopVisibleRefresh\(\);/);
});
test('a valid own result is authoritative, while contradictory results cannot suppress retry',()=>{
 const host='host',challenger='challenger';
 const mine={user_id:host,time_ms:8000};
 assert.deepEqual(validateDuelResultRows([mine],host,challenger),[mine]);
 assert.equal(validateDuelResultRows([mine,{...mine,time_ms:9000}],host,challenger),null);
 assert.match(source,/const uniqueResults = validatedResults \?\? \[\];/);
 assert.match(source,/const mine = uniqueResults.find\(row => row.user_id === userId\);/);
 assert.match(source,/const ownTimeConfirmed = status === 'matched' && mine !== undefined;/);
 assert.match(source,/if \(retryBusy \|\| completed \|\| terminalWithoutResult \|\| ownTimeConfirmed\) return;/);
 assert.match(source,/submissionError && !completed && !terminalWithoutResult && !ownTimeConfirmed/);
});
test('reconnecting during an outstanding result read never starts a second one',async()=>{
 let calls=0,release;
 const read=createFinishRefresh(()=>{calls++;return new Promise(resolve=>{release=resolve;});},()=>assert.fail('unexpected error'));
 const first=read.refresh();
 await read.refresh();
 assert.equal(calls,1);
 release();await first;
 const next=read.refresh();
 assert.equal(calls,2);
 read.close();release();await next;
 await read.refresh();assert.equal(calls,2);
});

test('a permission captured before login cannot revive on resume or after the second finish',()=>{
 const start=source.indexOf('const mayAbort =');
 const end=source.indexOf('const recoveryTitle =',start);
 assert.ok(start>0 && end>start);
 const render=new Function('useRef','useLayoutEffect','raceForeground','receiptSignal','mine','other','currentReceipt',
  'fetchError','resultDataError','mayRetry','submissionError','setConfirmAbort','setAbortError',
  "const status='matched',ownTimeConfirmed=!!mine;"+stripTypeScriptTypes(source.slice(start,end))+'return capturePermission;');
 const actions={current:null};
 let cleanup,visible=true;
 const show=(signal,mine=false,other=false,fresh=true,error=null,invalid=null,active=true)=>{
  cleanup?.();
  return render(()=>actions,fn=>{cleanup=fn();},()=>({visible:()=>visible}),signal,mine,other,fresh,error,invalid,active,true,()=>{},()=>{});
 };
 const first=new AbortController();
 const open=show(first.signal),retry=open('retry'),abort=open('abort');
 assert.ok(retry() && abort());
 visible=false;
 assert.ok(!retry() && !abort());
 first.abort();
 visible=true;
 assert.ok(!retry() && !abort());
 const next=new AbortController().signal;
 for(const args of [[false,false,false],[true,false,true,'offline'],[true,false,true,null,'invalid'],[true,true]]){
  const blocked=show(next,...args);
  assert.ok(!blocked('abort')() && !blocked('retry')());
 }
 const waiting=show(next,true),cancel=waiting('abort');
 assert.ok(cancel() && !waiting('retry')());
 show(next,true,true);
 assert.ok(!cancel());
 const recovered=show(next,false,false,true,null,null,false);
 assert.ok(!recovered('retry')() && recovered('abort')());
 assert.ok(!cancel() && !retry() && !abort());
 cleanup();
 assert.ok(!recovered('abort')());
});

test('finish retry and abort synchronously exclude one another before either async action',()=>{
 const retry=source.slice(source.indexOf('const retrySubmission ='),source.indexOf('const abort ='));
 const abort=source.slice(source.indexOf('const abort ='),source.indexOf('  return (',source.indexOf('const abort =')));
 assert.match(source,/const pendingActionRef = useRef<'retry' \| 'abort' \| null>\(null\)/);
 assert.match(retry,/if \(pendingActionRef.current !== null\) return;\s*pendingActionRef.current = 'retry';\s*setRetryBusy\(true\);\s*try \{ await onRetrySubmit\(canWrite\); \}/);
 assert.match(retry,/finally \{\s*pendingActionRef.current = null;\s*setRetryBusy\(false\);/);
 assert.match(abort,/if \(awaitingVerdict \|\| checking\) return;/);
 assert.match(abort,/if \(pendingActionRef.current !== null\) return;\s*pendingActionRef.current = 'abort';\s*setAbortBusy\(true\);/);
 assert.match(abort,/catch \{\s*setAbortError[\s\S]*?refreshResults.current\('lost-abort'\);\s*\} finally \{\s*pendingActionRef.current = null;/);
 assert.match(source,/void retrySubmission\(\); \}\} disabled=\{retryBusy \|\| abortBusy \|\| checking\}/);
 assert.match(source,/disabled=\{abortBusy \|\| retryBusy \|\| checking\} onClick=\{\(\) => \{ void abort\(\); \}\}/);
 assert.match(source,/disabled=\{!mayAbort \|\| retryBusy \|\| abortBusy \|\| checking\} onClick=\{\(\) => setConfirmAbort\(true\)\}/);
});
