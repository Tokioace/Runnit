import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyRegionSelection,normalizeRankingRegion,detectRankingRegion,browseRankingRegion,returnToCurrentRegion,confirmRankingMembership,rankingQuery} from '../src/lib/leaderboardRegion.ts';
const a={countryCode:'DE',countryName:'Deutschland',cityId:'fixture:1',cityName:'Stuttgart'};
const b={countryCode:'GR',countryName:'Griechenland',cityId:'fixture:2',cityName:'Athen'};
test('current location defaults to local ranks without silently assigning membership',()=>{
 const s=detectRankingRegion(emptyRegionSelection,a);
 assert.deepEqual(rankingQuery(s,'city'),{scope:'city',countryCode:'DE',cityId:'fixture:1'});
 assert.deepEqual(rankingQuery(s,'country'),{scope:'country',countryCode:'DE'});
 assert.equal(s.membership,null);
});
test('manual browsing survives location updates and never alters confirmed membership',()=>{
 let s=confirmRankingMembership(detectRankingRegion(emptyRegionSelection,a),a);
 s=browseRankingRegion(s,b);
 s=detectRankingRegion(s,{...a,cityId:'fixture:3'});
 assert.deepEqual(rankingQuery(s,'city'),{scope:'city',countryCode:'GR',cityId:'fixture:2'});
 assert.deepEqual(s.membership,a);
 assert.equal(rankingQuery(returnToCurrentRegion(s),'city').cityId,'fixture:3');
 assert.equal(confirmRankingMembership(s,null).membership,null);
});
test('missing location and incomplete city never silently become global',()=>{
 assert.equal(rankingQuery(emptyRegionSelection,'city'),null);
 assert.deepEqual(rankingQuery(emptyRegionSelection,'global'),{scope:'global'});
 assert.equal(normalizeRankingRegion({...a,cityId:null}),null);
 assert.equal(normalizeRankingRegion({...a,countryCode:'DEU'}),null);
 const s=browseRankingRegion(emptyRegionSelection,{...a,cityId:null,cityName:null});
 assert.equal(rankingQuery(s,'city'),null);
 assert.deepEqual(rankingQuery(s,'country'),{scope:'country',countryCode:'DE'});
});
