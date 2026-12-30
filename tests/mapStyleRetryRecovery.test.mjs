import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {isTerrainError} from '../src/lib/mapTerrain.ts';

test('style retry restores current GPS radar after the new source exists, not before',()=>{
 const source=readFileSync(new URL('../src/components/map/ArcadeMapLibreView.tsx',import.meta.url),'utf8');
 const start=source.indexOf('function syncRadar('),end=source.indexOf('/** Make bright',start);
 assert.ok(start>=0&&end>start);
 const syncBody=source.slice(start,end).replace('map: GLMap, userCoords: MapCoordinate | null','map, userCoords').replace(' as GeoJSONSource | undefined','');
 const radarId='runnit-gps-radar';
 const syncRadar=new Function('RADAR_ID','finiteCoords','radarPolygon',syncBody+'\nreturn syncRadar;')(radarId,p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180,p=>({type:'Feature',position:p}));
 const onStart=source.indexOf('    const onStyle = () => {'),onEnd=source.indexOf('    const onZoomEnd',onStart);
 assert.ok(onStart>=0&&onEnd>onStart);
 const onBody=stripTypeScriptTypes(source.slice(onStart,onEnd));
 const retryStart=source.indexOf('  useEffect(() => {\n    // A retry reinitializes');
 const retryEnd=source.indexOf('  }, [retryTick]);',retryStart)+'  }, [retryTick]);'.length;
 assert.ok(retryStart>=0&&retryEnd>retryStart);
 const retryBody=source.slice(retryStart,retryEnd);
 assert.match(source,/return \(\) => \{\s*mapRef.current = null;\s*coverage.current\?\.dispose\(\);\s*coverage.current = null;\s*map.off\('style.load', onStyle\)/);
 assert.match(source,/syncRadar\(map, userCoords\);\s*\}, \[ready, userCoords\?\.lat, userCoords\?\.lng\]\)/);
 let radar=null,loaded=0,errors=0,ready=0,community=0,hotspots=0,styleCalls=0,throws=false;
 const point={lat:48,lng:9},next={lat:49,lng:10};
 const gps={current:point},writes=[];
 const map={
  getSource(id){assert.equal(id,radarId);return radar;},
  getStyle:()=>({name:'online'}),getZoom:()=>16,getCenter:()=>({lat:48,lng:9}),
  setStyle(url,options){assert.equal(url,'existing-style');assert.deepEqual(options,{diff:false});styleCalls++;if(throws)throw Error('style failed');radar=null;}
 };
 const mapRef={current:map},callbacks={current:{onTilesLoaded:()=>{loaded++;assert.ok(radar);},onTilesError:()=>errors++,onWideViewChange:()=>{},onCameraChange:()=>{}}};
 const styleArcadeMap=m=>{assert.equal(m,map);radar={setData:data=>writes.push(data)};};
 const coverage={current:null};
 const {onStyle,onFailure}=new Function('streetMap','coverage','map','mapRef','styleArcadeMap','syncRadar','latestGpsRef','syncDistantDots','livePlayersRef','liveRunsRef','liveRegionalRef','syncHotspotTestLayers','hotspotEnabledRef','callbacks','setReady','isTerrainError',onBody+'\nreturn {onStyle,onFailure};')(false,coverage,map,mapRef,styleArcadeMap,syncRadar,gps,()=>community++,{current:[]},{current:[]},{current:[]},()=>hotspots++,{current:false},callbacks,v=>{assert.equal(v,true);ready++;},isTerrainError);
 const retry=n=>new Function('coverage','setMapped','useEffect','mapRef','retryTick','STYLE_URL','callbacks',retryBody)(coverage,visible=>assert.equal(visible,false),fn=>fn(),mapRef,n,'existing-style',callbacks);
 retry(0);assert.equal(styleCalls,0);
 onStyle();assert.deepEqual(writes.at(-1),{type:'Feature',position:point});assert.equal(loaded,1);
 retry(1);assert.equal(styleCalls,1);assert.equal(radar,null);
 gps.current=next;syncRadar(map,next);assert.equal(writes.length,1);
 onStyle();assert.deepEqual(writes.at(-1),{type:'Feature',position:next});assert.equal(loaded,2);
 retry(2);gps.current=null;onStyle();assert.deepEqual(writes.at(-1),{type:'FeatureCollection',features:[]});
 assert.equal(loaded,3);assert.equal(ready,3);assert.equal(community,3);assert.equal(hotspots,3);
 retry(3);gps.current={lat:91,lng:9};onStyle();assert.deepEqual(writes.at(-1),{type:'FeatureCollection',features:[]});
 throws=true;retry(4);assert.equal(errors,1);
 onFailure({sourceId:'runnit-terrain'});assert.equal(errors,1);
 onFailure();assert.equal(errors,2);
 let checks=0;
 coverage.current={setup:()=>checks++,isLost:()=>false};
 onStyle();onFailure();assert.equal(checks,1);assert.equal(errors,2);assert.equal(loaded,4);
 const count=writes.length;mapRef.current=null;onStyle();onFailure();retry(5);assert.equal(writes.length,count);assert.equal(loaded,4);assert.equal(errors,2);assert.equal(styleCalls,4);
});
