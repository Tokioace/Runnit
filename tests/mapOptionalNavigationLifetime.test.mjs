import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withRequestDeadline } from '../src/lib/requestDeadline.ts';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('optional map ghost read retires prior city and account, and handles transport failure', async()=>{
 const src=read('src/screens/MapScreen.tsx');
 const start=src.indexOf('  // Normal map renders only verified activity.'),end=src.indexOf('  // Approximate IP fallback',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end).replace('let newPlayers: Player[]','let newPlayers').replace('(r: any, idx: number)','(r, idx)').replace('const username: string','const username').replace('} as Player;','};');
 const db=read('src/db/getTopGhostRuns.ts');
 assert.match(db,/withRequestDeadline\(signal => supabase.rpc\('get_top_ghost_runs', \{ city_name: city, limit_count: limitCount \}\).abortSignal\(signal\), 15000, parentSignal\)/);
 const code=db.slice(db.indexOf('export async function')).replace('export async function','async function').replace('supabase: SupabaseClient, city: string, limitCount: number = 100, parentSignal?: AbortSignal','supabase, city, limitCount = 100, parentSignal');
 const calls=[],writes=[];let loading=false;
 const client={rpc(name,args){assert.equal(name,'get_top_ghost_runs');return {abortSignal(signal){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});calls.push({args,signal,resolve,reject});return promise;}};}};
 const getTopGhostRuns=new Function('withRequestDeadline',code+'\nreturn getTopGhostRuns;')((fn,ms,parent)=>{assert.equal(ms,15000);return withRequestDeadline(fn,20,parent);});
 const run=new Function('useEffect','authUser','cityName','setPlayers','setLoadingGhosts','getTopGhostRuns','supabase','center','colorForUsernameToHex',body);
 const launch=(id,city)=>{let cleanup;run(fn=>{cleanup=fn();},id?{id}:null,city,v=>writes.push(v),v=>{loading=v;},getTopGhostRuns,client,{lat:48,lng:9},()=> '#fff');return cleanup;};
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 let cleanup=launch('one','A');assert.equal(loading,true);assert.deepEqual(writes.at(-1),[]);
 const old=calls[0];cleanup();assert.equal(old.signal.aborted,true);
 cleanup=launch('two','B');assert.equal(calls.length,2);assert.deepEqual(calls[1].args,{city_name:'B',limit_count:100});
 calls[1].resolve({data:[{id:'current',username:'runner',time_ms:1000}],error:null});await flush();
 assert.equal(writes.at(-1)[0].id,'current');assert.equal(writes.at(-1)[0].source,'server-unverified');assert.equal(loading,false);
 old.resolve({data:[{id:'stale'}],error:null});await flush();assert.equal(writes.at(-1)[0].id,'current');
 cleanup();cleanup=launch('two','C');calls[2].reject(Error('offline'));await flush();assert.deepEqual(writes.at(-1),[]);assert.equal(loading,false);
 cleanup();cleanup=launch('two','D');await new Promise(r=>setTimeout(r,50));assert.equal(calls[3].signal.aborted,true);assert.equal(loading,false);
 calls[3].resolve({data:[{id:'late'}],error:null});await flush();assert.deepEqual(writes.at(-1),[]);
 cleanup();launch(null,'D');assert.equal(calls.length,4);assert.deepEqual(writes.at(-1),[]);
});

test('hotspot cluster responses are scoped to latest click, source, map and view',async()=>{
 const src=read('src/components/map/ArcadeMapLibreView.tsx');
 const start=src.indexOf('    const onTestHotspotClick ='),end=src.indexOf("    map.on('click', HOTSPOT_TEST_CIRCLES",start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end).replace("event: import('maplibre-gl').MapLayerMouseEvent",'event').replace('target: [number, number]','target').replace(' as GeoJSONSource | undefined','');
 const pending=[],moves=[];const source={getClusterExpansionZoom(id){return new Promise((resolve,reject)=>pending.push({id,resolve,reject}));}};
 let liveSource=source;
 const map={getSource:()=>liveSource,getZoom:()=>8,easeTo:options=>moves.push(options)};
 const mapRef={current:map},latestViewRef={current:'map'},hotspotEnabledRef={current:true},hotspotClickRevision={current:0};
 const click=new Function('map','mapRef','latestViewRef','hotspotEnabledRef','hotspotClickRevision','HOTSPOT_TEST_CENTERS_SOURCE',body+'\nreturn onTestHotspotClick;')(map,mapRef,latestViewRef,hotspotEnabledRef,hotspotClickRevision,'source');
 const event=(id,x=9)=>({features:[{geometry:{type:'Point',coordinates:[x,48]},properties:{cluster_id:id}}]});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 click(event(1));click(event(2,10));pending[1].resolve(11);await flush();pending[0].resolve(9);await flush();assert.equal(moves.length,1);assert.deepEqual(moves[0].center,[10,48]);
 click(event(3));latestViewRef.current='list';pending[2].reject(Error());await flush();assert.equal(moves.length,1);
 latestViewRef.current='map';click(event(4));hotspotEnabledRef.current=false;pending[3].resolve(10);await flush();assert.equal(moves.length,1);
 hotspotEnabledRef.current=true;click(event(5));liveSource={};pending[4].resolve(10);await flush();assert.equal(moves.length,1);
 liveSource=source;click(event(6));hotspotClickRevision.current++;pending[5].resolve(10);await flush();assert.equal(moves.length,1);
 click(event(7));mapRef.current=null;pending[6].reject(Error());await flush();assert.equal(moves.length,1);
 mapRef.current=map;click(event(8));pending[7].reject(Error());await flush();assert.equal(moves.length,2);
 assert.match(src,/previousHotspotContext.view !== view/);
 assert.match(src,/map.on\('dragstart', retireHotspotClick\)/);
 assert.match(src,/map.off\('dragstart', retireHotspotClick\)/);
 assert.match(src,/if \(!active \|\| mapRef.current !== map \|\| latestViewRef.current !== 'map'\) return;/);
 assert.match(src,/livePlayersRef.current.some\(live => live.id === person.id/);
});
