import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkTestFlight} from '../scripts/check-testflight.mjs';

const args = ['2345678910','1207','group-one','group-two'];
const token = 'fixture.never.sent';
function fixture() {
  const included = [];
  function add(type, id, attributes) {
    included.push({type, id, attributes});
    return {type, id};
  }
  const relationships = {
    app:{data:add('apps',args[0],{bundleId:'app.runnit.ios'})},
    preReleaseVersion:{data:add('preReleaseVersions','release',{version:'1.1',platform:'IOS'})},
    buildBetaDetail:{data:add('buildBetaDetails','detail',{externalBuildState:'IN_BETA_TESTING'})},
    betaAppReviewSubmission:{data:add('betaAppReviewSubmissions','review',{betaReviewState:'APPROVED'})},
    betaGroups:{data:args.slice(2).map(id=>add('betaGroups',id,{isInternalGroup:false}))}
  };
  const attributes = {version:args[1], expired:false, processingState:'VALID',
    buildAudienceType:'APP_STORE_ELIGIBLE', expirationDate:new Date(Date.now()+86400000).toISOString()};
  const result = {data:[{type:'builds',id:'candidate',attributes,relationships}],included};
  const resources = Object.fromEntries(included.map(row=>[row.id,row.attributes]));
  const paths = [];
  const members = {data:[{type:'betaTesters',id:'private-tester-id'}]};
  async function request(url,options) {
    assert.equal(url.origin,'https://api.appstoreconnect.apple.com');
    assert.equal(options.method,'GET');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,'Bearer '+token);
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(!url.href.includes(token));
    paths.push(url.pathname);
    if(url.pathname==='/v1/builds'){
      for(const [name,value] of Object.entries({app:args[0],version:args[1],
        'preReleaseVersion.platform':'IOS','preReleaseVersion.version':'1.1'}))
        assert.equal(url.searchParams.get('filter['+name+']'),value);
      assert.equal(url.searchParams.get('include'),'app,preReleaseVersion,buildBetaDetail,betaAppReviewSubmission,betaGroups');
      return Response.json(result);
    }
    assert.equal(url.search,'?limit=1');
    return Response.json(members);
  }
  return {attributes,relationships,result,resources,members,paths,request};
}

test('external TestFlight status is specific to the signed version and every requested group',async()=>{
  const f=fixture();
  const report=await checkTestFlight(args,token,f.request);
  assert.deepEqual(f.paths,['/v1/builds',...args.slice(2).map(id=>'/v1/betaGroups/'+id+'/relationships/betaTesters'),'/v1/builds']);
  assert.equal(report.assignedExternalGroupsWithMembers,2);
  assert.equal(report.externalBuildState,'IN_BETA_TESTING');
  assert.equal(report.review,'APPROVED');
  assert.equal(report.build,args[1]);
  assert.doesNotMatch(JSON.stringify(report),/private-tester|fixture|2345678910|group-one/);
  const source=readFileSync(new URL('../scripts/verify-ios-project.py',import.meta.url),'utf8');
  assert.equal(report.version,source.match(/^MARKETING_VERSION = "([^"]+)"/m)[1]);
  assert.equal(report.bundle,'app.runnit.ios');
});

test('no new review submission is distinct from an omitted relationship or a pending review',async()=>{
  const f=fixture();
  f.relationships.betaAppReviewSubmission.data=null;
  assert.equal((await checkTestFlight(args,token,f.request)).review,null);
  delete f.relationships.betaAppReviewSubmission;
  await assert.rejects(checkTestFlight(args,token,f.request));
});

test('a matching included object alone cannot authorize a different release or group',async()=>{
  for(const change of [
    f=>f.result.data.push(f.result.data[0]),f=>f.result.links={next:'https://invalid.example'},
    f=>f.result.meta={paging:{total:2}},f=>f.result.data[0].type='apps',
    f=>f.attributes.version='951',f=>f.relationships.app.data.id='other',
    f=>f.resources[args[0]].bundleId='app.other.ios', f=>f.resources.release.version='1.0',
    f=>f.resources.release.platform='MAC_OS', f=>f.relationships.buildBetaDetail.data.id='other',
    f=>f.result.included.push({...f.result.included[2]}),f=>f.relationships.betaGroups.data.pop(),
    f=>f.resources['group-two'].isInternalGroup=true, f=>delete f.resources['group-one'].isInternalGroup,
    f=>f.resources.review.betaReviewState='REJECTED',f=>f.resources.review.betaReviewState='IN_REVIEW'
  ]){
    const f=fixture(); change(f);
    await assert.rejects(checkTestFlight(args,token,f.request),String(change));
    assert.deepEqual(f.paths,['/v1/builds']);
  }
});

test('processing, compliance, internal-only and expired builds do not count as external testing',async()=>{
  for(const patch of [{processingState:'PROCESSING'},{processingState:'FAILED'},{expired:true},
    {buildAudienceType:'INTERNAL_ONLY'},{expirationDate:'invalid'},{expirationDate:'2099-02-30T01:00:00Z'},{expirationDate:'2020-01-01T00:00:00Z'}]){
    const f=fixture(); Object.assign(f.attributes,patch);
    await assert.rejects(checkTestFlight(args,token,f.request));
  }
  for(const state of ['MISSING_EXPORT_COMPLIANCE','WAITING_FOR_BETA_REVIEW','BETA_APPROVED',
    'READY_FOR_BETA_TESTING','EXPIRED','BETA_REJECTED',null]){
    const f=fixture(); f.resources.detail.externalBuildState=state;
    await assert.rejects(checkTestFlight(args,token,f.request),state ? new RegExp(state) : /Unbekannter Status/);
  }
  const f=fixture(); f.resources.detail.externalBuildState=token;
  await assert.rejects(checkTestFlight(args,token,f.request),e=>!e.message.includes(token));
});

test('every external group needs members even when the first is populated',async()=>{
  const f=fixture();
  await assert.rejects(checkTestFlight(args,token,(url,init)=>url.pathname.includes('group-two')
    ?Response.json({data:[]}):f.request(url,init)),/Testperson/);
  f.members.data[0].type='betaGroups';
  await assert.rejects(checkTestFlight(args,token,f.request),/Testperson/);
});

test('invalid input stops before network and Apple errors cannot leak tokens or private details',async()=>{
  let calls=0;
  const fail=()=>{calls++;throw Error(token);};
  for(const input of [args.slice(0,2),[args[0],'951',args[2]],[...args,'../bad'],[...args,args[2]]])
    await assert.rejects(checkTestFlight(input,token,fail));
  await assert.rejects(checkTestFlight(args,'not-a-jwt',fail));
  assert.equal(calls,0);
  for(const request of [fail,()=>Response.json({errors:[{detail:token}]},{status:403}),
    ()=>({status:200,redirected:true,json:()=>fixture().result}),()=>new Response('broken')]){
    await assert.rejects(checkTestFlight(args,token,request),error=>{
      assert.doesNotMatch(error.message,/fixture/);
      assert.match(error.message,/Zugriff/);
      return true;
    });
  }
});

test('a replaced or revoked build during group checks cannot produce a positive status',async()=>{
  for(const change of [f=>f.result.data[0].id='other',f=>f.relationships.betaGroups.data.pop(),
    f=>f.resources.detail.externalBuildState='EXPIRED',f=>f.attributes.expired=true]){
    const f=fixture();
    await assert.rejects(checkTestFlight(args,token,async(url,init)=>{
      if(url.pathname.includes('group-two')) change(f);
      return f.request(url,init);
    }));
    assert.equal(f.paths.filter(path=>path==='/v1/builds').length,2);
  }
});

function addGroup(f, id, internal) {
  const ref = {type:'betaGroups', id};
  f.relationships.betaGroups.data.push(ref);
  f.result.included.push({...ref, attributes:{isInternalGroup:internal}});
}

test('external distribution must equal the intended groups in either order, ignoring internal groups',async()=>{
  const f=fixture();
  addGroup(f,'internal',true);
  f.relationships.betaGroups.data.reverse();
  f.relationships.betaGroups.meta={paging:{total:3}};
  const report=await checkTestFlight(args,token,f.request);
  assert.equal(report.assignedExternalGroupsWithMembers,2);
  assert.equal(f.paths.length,4);
  assert.ok(!f.paths.some(path=>path.includes('internal')));
});

test('unexpected external, ambiguous and truncated assignments never pass or expose IDs',async()=>{
  for(const change of [
    f=>addGroup(f,'unplanned',false),f=>addGroup(f,'unplanned',null),
    f=>f.relationships.betaGroups.data.push({type:'betaGroups',id:'unplanned'}),
    f=>f.relationships.betaGroups.links={next:'more'},
    f=>f.relationships.betaGroups.meta={paging:{total:3}},
    f=>f.relationships.betaGroups.meta={paging:{total:1}},
    f=>{ addGroup(f,'unplanned',true); f.relationships.betaGroups.data.push(f.relationships.betaGroups.data[2]); }
  ]){
    const f=fixture(); change(f);
    await assert.rejects(checkTestFlight(args,token,f.request),error=>!error.message.includes('unplanned'));
    assert.deepEqual(f.paths,['/v1/builds']);
  }
});

test('at the included group limit a matching total is required to exclude a hidden page',async()=>{
  const f=fixture();
  for(let i=0;i<48;i++) addGroup(f,'internal-'+i,true);
  await assert.rejects(checkTestFlight(args,token,f.request),/Gruppenliste/);
  f.relationships.betaGroups.meta={paging:{total:50}};
  assert.equal((await checkTestFlight(args,token,f.request)).assignedExternalGroupsWithMembers,2);
  addGroup(f,'overflow',true);
  f.relationships.betaGroups.meta.paging.total=51;
  await assert.rejects(checkTestFlight(args,token,f.request),/Gruppenliste/);
});

test('an additional external group during membership reads invalidates the final report',async()=>{
  const f=fixture();
  await assert.rejects(checkTestFlight(args,token,async(url,init)=>{
    if(url.pathname.includes('group-two')) addGroup(f,'unplanned',false);
    return f.request(url,init);
  }),/Unerwartete externe Testgruppe/);
  assert.equal(f.paths.filter(path=>path==='/v1/builds').length,2);
});

// The final release check must see older marketing versions, including 951.
// The normal pre-cutover check remains usable while both versions coexist.
const finalArgs=['--only-active',...args];
function distribution(){
  const f=fixture();
  const inventory=structuredClone(f.result);
  const row=inventory.data[0];
  delete row.relationships.betaGroups;
  delete row.relationships.betaAppReviewSubmission;
  inventory.included=inventory.included.filter(x=>['apps','preReleaseVersions','buildBetaDetails'].includes(x.type));
  const old=structuredClone(row);
  old.id='previous';
  old.attributes.version='951';
  old.relationships.preReleaseVersion.data.id='older-release';
  old.relationships.buildBetaDetail.data.id='older-detail';
  const oldState={externalBuildState:'READY_FOR_BETA_TESTING'};
  inventory.data.unshift(old);
  inventory.meta={paging:{total:2,limit:200}};
  inventory.included.push(
    {type:'preReleaseVersions',id:'older-release',attributes:{version:'1.0',platform:'IOS'}},
    {type:'buildBetaDetails',id:'older-detail',attributes:oldState}
  );
  const reads=[];
  async function request(url,init){
    if(url.pathname==='/v1/builds' && !url.searchParams.has('filter[version]')){
      assert.equal(url.origin,'https://api.appstoreconnect.apple.com');
      assert.equal(init.method,'GET');
      assert.equal(init.redirect,'error');
      assert.equal(init.cache,'no-store');
      assert.equal(init.headers.Authorization,'Bearer '+token);
      assert.ok(init.signal instanceof AbortSignal);
      const params=url.searchParams;
      assert.equal(params.get('filter[app]'),args[0]);
      assert.equal(params.get('filter[preReleaseVersion.platform]'),'IOS');
      assert.equal(params.get('filter[processingState]'),'VALID');
      assert.equal(params.get('filter[buildAudienceType]'),'APP_STORE_ELIGIBLE');
      assert.equal(params.get('filter[expired]'),'false');
      assert.equal(params.get('limit'),'200');
      assert.equal(params.get('include'),'app,preReleaseVersion,buildBetaDetail');
      assert.doesNotMatch(url.search,/betaGroups|individualTesters|preReleaseVersion\.version|betaAppReviewSubmission/);
      reads.push(f.paths.filter(p=>p.includes('/relationships/')).length);
      return Response.json(inventory);
    }
    return f.request(url,init);
  }
  return {request,inventory,old,oldState,row,reads,f};
}

test('only-active checks all iOS versions on both sides of the membership reads',async()=>{
  const d=distribution();
  const report=await checkTestFlight(finalArgs,token,d.request);
  assert.deepEqual(d.reads,[0,2]);
  assert.equal(report.onlyActiveExternalIOSBuild,true);
  assert.equal(report.build,args[1]);
  assert.doesNotMatch(JSON.stringify(report),/previous|"951"|private-tester|group-one|fixture|2345678910/);
});

test('the existing access check can pass during handover but the sole-build check cannot',async()=>{
  const d=distribution();
  d.oldState.externalBuildState='IN_BETA_TESTING';
  const report=await checkTestFlight(args,token,d.request);
  assert.equal(report.onlyActiveExternalIOSBuild,undefined);
  assert.deepEqual(d.reads,[]);
  await assert.rejects(checkTestFlight(finalArgs,token,d.request),/Weitere externe/);
  assert.deepEqual(d.reads,[2]);
});

test('another active version or a missing candidate during group verification stops the final check',async()=>{
  for(const change of [d=>d.oldState.externalBuildState='IN_BETA_TESTING',d=>d.row.id='substitute']){
    const d=distribution();
    await assert.rejects(checkTestFlight(finalArgs,token,(url,init)=>{
      if(url.pathname.includes('group-two'))change(d);
      return d.request(url,init);
    }));
    assert.deepEqual(d.reads,[0,2]);
  }
});

test('a truncated, inconsistent or unsupported inventory cannot establish sole distribution',async()=>{
  for(const change of [
    d=>d.inventory.links={next:'https://invalid.example/'+token},
    d=>delete d.inventory.meta, d=>d.inventory.meta.paging.total=3,
    d=>d.inventory.data=[],d=>d.old.id=d.row.id,d=>d.old.relationships.app.data.id='foreign',
    d=>d.inventory.included.at(-2).attributes.platform='TV_OS',
    d=>d.old.attributes.buildAudienceType='INTERNAL_ONLY',d=>d.row.attributes.expired=true,
    d=>d.row.attributes.expirationDate='2099-01-01T00:00:00Z',
    d=>d.row.attributes.version='other',d=>d.old.relationships.buildBetaDetail.data.id='missing',
    d=>d.oldState.externalBuildState=token,d=>delete d.oldState.externalBuildState,
    d=>d.inventory.included.push(d.inventory.included.at(-1)),
    d=>d.inventory.included.find(r=>r.id==='detail').attributes.externalBuildState='BETA_APPROVED'
  ]){
    const d=distribution();
    change(d);
    await assert.rejects(checkTestFlight(finalArgs,token,d.request),e=>!e.message.includes(token),String(change));
    assert.deepEqual(d.reads,[0]);
  }
});
