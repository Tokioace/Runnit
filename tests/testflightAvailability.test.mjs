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
const beforeArgs=['--before-upload',args[0]];

function beforeFixture(change=()=>{}){
  const d=distribution(), calls=[];
  d.oldState.externalBuildState='IN_BETA_TESTING';
  return {...d,calls,async read(url,init){
    calls.push(url.pathname);
    assert.equal(url.origin,'https://api.appstoreconnect.apple.com');
    assert.equal(url.pathname,'/v1/builds');
    assert.equal(init.method,'GET');
    assert.equal(init.redirect,'error');
    assert.equal(init.cache,'no-store');
    assert.equal(init.headers.Authorization,'Bearer '+token);
    assert.deepEqual(Object.fromEntries(url.searchParams),{
      'filter[app]':args[0],'filter[preReleaseVersion.platform]':'IOS',limit:'200',
      include:'app,preReleaseVersion,buildBetaDetail',
      'fields[builds]':'version,expirationDate,expired,processingState,buildAudienceType,app,preReleaseVersion,buildBetaDetail',
      'fields[apps]':'bundleId','fields[preReleaseVersions]':'version,platform',
      'fields[buildBetaDetails]':'externalBuildState',
    });
    if(calls.length===2)change(d);
    return Response.json(d.inventory);
  }};
}

test('before upload reads only the two complete iOS inventories and reports no private identifiers',async()=>{
  const f=beforeFixture(d=>d.inventory.data.reverse());
  const result=await checkTestFlight(beforeArgs,token,f.read);
  assert.deepEqual(f.calls,['/v1/builds','/v1/builds']);
  assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
  assert.deepEqual(result,{bundle:'app.runnit.ios',checkedAt:result.checkedAt,
    previousBuild:{version:'1.0',build:'951',state:'IN_BETA_TESTING'},
    highestObservedIOSBuild:'1207',activeExternalIOSBuildCount:2});
});

test('a later build still consumes its number before processing, after expiry or for internal tests',async()=>{
  for(const patch of [{processingState:'PROCESSING'},{processingState:'FAILED'},
    {processingState:'INVALID'},{expired:true},{buildAudienceType:'INTERNAL_ONLY'}]){
    const f=beforeFixture();
    Object.assign(f.row.attributes,patch,{version:'10000'});
    delete f.row.relationships.buildBetaDetail;
    delete f.row.attributes.expirationDate;
    const result=await checkTestFlight(beforeArgs,token,f.read);
    assert.equal(result.highestObservedIOSBuild,'10000');
    assert.equal(result.activeExternalIOSBuildCount,1);
    assert.equal(result.previousBuild.state,'IN_BETA_TESTING');
  }
});

test('an expired or internal 951 is distinguishable from active access even before any successor exists',async()=>{
  for(const [patch,state] of [[{expired:true},'EXPIRED'],[{buildAudienceType:'INTERNAL_ONLY'},'INTERNAL_ONLY']]){
    const f=beforeFixture();
    Object.assign(f.old.attributes,patch);
    f.oldState.externalBuildState='NOT_APPLICABLE';
    f.inventory.data=[f.old];
    f.inventory.meta.paging.total=1;
    const result=await checkTestFlight(beforeArgs,token,f.read);
    assert.equal(result.highestObservedIOSBuild,'951');
    assert.equal(result.previousBuild.state,state);
    assert.equal(result.activeExternalIOSBuildCount,0);
  }
});

test('pre-upload inventory refuses partial responses, conflicting evidence and changes between reads',async()=>{
  for(const change of [
    d=>d.inventory.links={next:'https://invalid.example/'+token},
    d=>d.inventory.meta.paging.total=3,
    d=>d.old.attributes.version='952',
    d=>d.row.attributes.version='12.1',
    d=>d.row.attributes.version='1208',
    d=>d.old.id='changed',
    d=>d.row.attributes.expired=true,
    d=>d.old.attributes.buildAudienceType='INTERNAL_ONLY',
    d=>d.old.attributes.expirationDate='2021-01-01T00:00:00Z',
    d=>d.oldState.externalBuildState=token,
    d=>d.old.relationships.buildBetaDetail=d.row.relationships.buildBetaDetail,
    d=>d.inventory.included.find(x=>x.type==='apps').attributes.bundleId='other',
    d=>d.inventory.included.find(x=>x.id==='older-release').attributes.platform='TV_OS',
    d=>{d.inventory.data.push({...d.old,id:'duplicate'});d.inventory.meta.paging.total++;}
  ]){
    const f=beforeFixture(change);
    await assert.rejects(checkTestFlight(beforeArgs,token,f.read),error=>!error.message.includes(token),String(change));
    assert.deepEqual(f.calls,['/v1/builds','/v1/builds']);
  }
});

test('before upload never accepts credentials or group arguments on the command line',async()=>{
  const f=beforeFixture();
  for(const input of [['--before-upload'],['--before-upload',token],[...beforeArgs,'group-one']])
    await assert.rejects(checkTestFlight(input,token,f.read),/App-ID/);
  await assert.rejects(checkTestFlight(beforeArgs,'',f.read),/Token/);
  assert.deepEqual(f.calls,[]);
});

test('a consistently malformed inventory cannot yield a build-number recommendation',async()=>{
  for(const change of [
    d=>d.inventory.links={next:'https://invalid.example/'+token},
    d=>d.inventory.meta.paging.total=4,
    d=>d.row.attributes.version='123.4',
    d=>d.old.attributes.version='950',
    d=>d.oldState.externalBuildState=token,
    d=>d.old.attributes.expirationDate='2021-01-01T00:00:00Z',
    d=>d.row.attributes.buildAudienceType='INTERNAL_ONLY',
    d=>d.old.attributes.expired=true,
    d=>d.inventory.included.find(x=>x.type==='apps').attributes.bundleId='other',
    d=>d.inventory.included.find(x=>x.id==='older-release').attributes.platform='TV_OS'
  ]){
    const f=beforeFixture();
    change(f);
    await assert.rejects(checkTestFlight(beforeArgs,token,f.read),error=>!error.message.includes(token),String(change));
    assert.ok(f.calls.length>0&&f.calls.length<=2);
  }
});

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
  const reads=[],groups=[];
  const testers = new Map(args.slice(2).map(group=>[group,{
    data:[{type:'betaTesters',id:'private-tester',attributes:{state:'ACCEPTED'}}]
  }]));
  async function request(url,init){
    if(url.pathname.startsWith('/v1/betaGroups/')&&!url.pathname.includes('/relationships/')){
      assert.equal(url.origin,'https://api.appstoreconnect.apple.com');
      assert.equal(init.method,'GET');
      assert.equal(init.redirect,'error');
      assert.equal(init.cache,'no-store');
      assert.equal(init.headers.Authorization,'Bearer '+token);
      assert.ok(init.signal instanceof AbortSignal);
      const group=url.pathname.split('/')[3];
      assert.ok(testers.has(group));
      assert.equal(url.pathname,'/v1/betaGroups/'+group+'/betaTesters');
      assert.deepEqual(Object.fromEntries(url.searchParams),{'fields[betaTesters]':'state',limit:'50'});
      groups.push(group);
      return Response.json(testers.get(group));
    }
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
      reads.push(groups.length+f.paths.filter(p=>p.includes('/relationships/')).length);
      return Response.json(inventory);
    }
    return f.request(url,init);
  }
  return {request,inventory,old,oldState,row,reads,f,testers,groups};
}

test('only-active checks all iOS versions on both sides of the membership reads',async()=>{
  const d=distribution();
  const report=await checkTestFlight(finalArgs,token,d.request);
  assert.deepEqual(d.reads,[0,2]);
  assert.deepEqual(d.groups,args.slice(2));
  assert.equal(report.onlyActiveExternalIOSBuild,true);
  assert.equal(report.groupsWithObservedAcceptance,2);
  assert.equal(report.build,args[1]);
  assert.doesNotMatch(JSON.stringify(report),/previous|"951"|private-tester|group-one|fixture|2345678910/);
});

test('the existing access check can pass during handover but the sole-build check cannot',async()=>{
  const d=distribution();
  d.oldState.externalBuildState='IN_BETA_TESTING';
  const report=await checkTestFlight(args,token,d.request);
  assert.equal(report.onlyActiveExternalIOSBuild,undefined);
  assert.equal(report.groupsWithObservedAcceptance,undefined);
  assert.deepEqual(d.groups,[]);
  assert.deepEqual(d.reads,[]);
  await assert.rejects(checkTestFlight(finalArgs,token,d.request),/Weitere externe/);
  assert.deepEqual(d.reads,[2]);
});

function members(...states){
  return {data:states.map((state,i)=>({type:'betaTesters',id:'private-tester-'+i,attributes:{state}}))};
}

const handoverArgs=['--check-handover',...args];
function handover(){
  const d=distribution(), old=fixture(), order=[];
  old.result.data[0].id='previous';
  old.attributes.version='951';
  old.resources.release.version='1.0';
  function rename(relationship,id){
    const ref=old.relationships[relationship].data;
    const resource=old.result.included.find(x=>x.type===ref.type&&x.id===ref.id);
    ref.id=resource.id=id;
  }
  rename('preReleaseVersion','older-release');
  rename('buildBetaDetail','older-detail');
  rename('betaAppReviewSubmission','previous-review');
  d.oldState.externalBuildState='IN_BETA_TESTING';
  d.old.attributes.expirationDate=old.attributes.expirationDate;
  const request=async(url,init)=>{
    const build=url.searchParams.get('filter[version]');
    order.push(build??(url.pathname==='/v1/builds'?'inventory':'group'));
    if(build!=='951')return d.request(url,init);
    assert.equal(url.origin,'https://api.appstoreconnect.apple.com');
    assert.equal(url.pathname,'/v1/builds');
    assert.equal(url.searchParams.get('filter[app]'),args[0]);
    assert.equal(url.searchParams.get('filter[preReleaseVersion.platform]'),'IOS');
    assert.equal(url.searchParams.get('filter[preReleaseVersion.version]'),'1.0');
    assert.equal(init.method,'GET');
    assert.equal(init.redirect,'error');
    assert.equal(init.cache,'no-store');
    assert.equal(init.headers.Authorization,'Bearer '+token);
    return Response.json(old.result);
  };
  return {...d,listedOld:d.old,old,order,rename,request};
}

test('handover checks 1.0 (951) and 1.1 on either side of one invitation read per group',async()=>{
  const d=handover();
  addGroup(d.old,'old-internal',true);
  d.old.relationships.betaGroups.data.reverse();
  d.old.relationships.betaAppReviewSubmission.data=null;
  d.testers.set('group-two',members('INVITED'));
  const report=await checkTestFlight(handoverArgs,token,d.request);
  assert.deepEqual(d.order,[args[1],'951','inventory','group','group','951',args[1],'inventory']);
  assert.deepEqual(d.groups,args.slice(2));
  assert.deepEqual(d.reads,[0,2]);
  assert.equal(report.build,args[1]);
  assert.equal(report.sameExternalGroups,true);
  assert.equal(report.activeExternalIOSBuildCount,2);
  assert.deepEqual(report.previousExternalBuild,{version:'1.0',build:'951',expiresAt:d.old.attributes.expirationDate});
  assert.equal(report.groupsWithObservedAcceptance,1);
  assert.equal(report.onlyActiveExternalIOSBuild,undefined);
  assert.doesNotMatch(JSON.stringify(report),/private-tester|group-one|group-two|older-detail|fixture|2345678910/);
});

function addParallelBuild(d,state){
  const other=structuredClone(d.row);
  other.id='parallel';
  other.attributes.version='1206';
  other.relationships.buildBetaDetail.data.id='parallel-detail';
  d.inventory.data.push(other);
  d.inventory.included.push({type:'buildBetaDetails',id:'parallel-detail',attributes:{externalBuildState:state}});
  d.inventory.meta.paging.total++;
}

test('handover rejects a third active beta before reading invitations or appearing during the check',async()=>{
  for(const later of [false,true]){
    const d=handover();
    if(!later)addParallelBuild(d,'IN_BETA_TESTING');
    await assert.rejects(checkTestFlight(handoverArgs,token,(url,init)=>{
      if(later && url.pathname.includes('group-two'))addParallelBuild(d,'IN_BETA_TESTING');
      return d.request(url,init);
    }),/Weitere externe/);
    assert.deepEqual(d.reads,later?[0,2]:[0]);
    assert.deepEqual(d.groups,later?args.slice(2):[]);
  }
});

test('handover allows an inactive build of the same version but requires both active Apple resources',async()=>{
  const d=handover();
  addParallelBuild(d,'READY_FOR_BETA_TESTING');
  assert.equal((await checkTestFlight(handoverArgs,token,d.request)).activeExternalIOSBuildCount,2);
  for(const change of [
    x=>{x.inventory.data.shift();x.inventory.meta.paging.total--},
    x=>x.listedOld.attributes.version='952',
    x=>x.listedOld.attributes.expirationDate='2099-01-01T00:00:00Z',
    x=>x.listedOld.id='different',
    x=>x.oldState.externalBuildState='READY_FOR_BETA_TESTING',
    x=>x.inventory.links={next:'https://example.invalid/next'},
    x=>delete x.inventory.meta.paging.total,
    x=>addParallelBuild(x,token)
  ]){
    const invalid=handover();
    change(invalid);
    await assert.rejects(checkTestFlight(handoverArgs,token,invalid.request),e=>!e.message.includes(token),String(change));
    assert.deepEqual(invalid.groups,[]);
  }
});

test('a missing or different 951 audience, build or approval cannot establish overlap',async()=>{
  for(const change of [
    d=>d.old.result.data.pop(), d=>d.old.attributes.expired=true,
    d=>d.old.resources.release.version='1.1', d=>d.old.attributes.version=args[1],
    d=>d.old.resources.detail.externalBuildState='READY_FOR_BETA_TESTING',
    d=>d.old.resources.review.betaReviewState='IN_REVIEW',
    d=>d.old.relationships.betaGroups.data.pop(), d=>addGroup(d.old,'unexpected',false),
    d=>d.old.resources['group-one'].isInternalGroup=true,
    d=>d.old.result.data[0].id='candidate', d=>d.rename('buildBetaDetail','detail'),
    d=>d.rename('preReleaseVersion','release'), d=>d.rename('betaAppReviewSubmission','review')
  ]){
    const d=handover();
    change(d);
    await assert.rejects(checkTestFlight(handoverArgs,token,d.request),e=>{
      assert.doesNotMatch(e.message,/unexpected|group-one|fixture|2345678910/);
      return true;
    },String(change));
    assert.deepEqual(d.groups,[]);
  }
});

test('handover stops on a revoked invitation or changes to either build during the check',async()=>{
  for(const change of [
    d=>d.testers.set('group-two',members('REVOKED')),
    d=>d.old.attributes.expired=true, d=>d.old.relationships.betaGroups.data.pop(),
    d=>d.old.result.data[0].id='replacement', d=>d.rename('buildBetaDetail','new-detail'),
    d=>d.rename('preReleaseVersion','new-release'), d=>d.rename('betaAppReviewSubmission','new-review'),
    d=>d.f.relationships.betaAppReviewSubmission.data=null, d=>d.f.relationships.betaGroups.data.pop()
  ]){
    const d=handover();
    await assert.rejects(checkTestFlight(handoverArgs,token,(url,init)=>{
      if(url.pathname.includes('group-two'))change(d);
      return d.request(url,init);
    }),String(change));
    assert.deepEqual(d.groups,args.slice(2));
  }
});

test('951 must remain unexpired through the last inventory read',async t=>{
  const d=handover();
  let now=Date.now();
  const deadline=now+10000;
  t.mock.method(Date,'now',()=>now);
  d.listedOld.attributes.expirationDate=d.old.attributes.expirationDate=new Date(deadline).toISOString();
  await assert.rejects(checkTestFlight(handoverArgs,token,(url,init)=>{
    if(d.order.length===7)now=deadline;
    return d.request(url,init);
  }),/abgelaufen/);
  assert.equal(d.order.length,8);
});

test('check-invitations works before cutover, keeps 951 available and rechecks the candidate',async()=>{
  const input=['--check-invitations',...args];
  const d=distribution();
  d.oldState.externalBuildState='IN_BETA_TESTING';
  d.testers.set('group-one',members('INVITED'));
  d.testers.set('group-two',members('INVITED'));
  const report=await checkTestFlight(input,token,d.request);
  assert.equal(report.groupsWithObservedAcceptance,0);
  assert.equal(report.onlyActiveExternalIOSBuild,undefined);
  assert.deepEqual(d.reads,[]);
  assert.deepEqual(d.groups,args.slice(2));
  assert.deepEqual(d.f.paths,['/v1/builds','/v1/builds']);
  d.testers.set('group-two',members('REVOKED'));
  await assert.rejects(checkTestFlight(input,token,d.request),/Einladung/);
  d.testers.set('group-two',members('ACCEPTED'));
  await assert.rejects(checkTestFlight(input,token,(url,init)=>{
    if(url.pathname.includes('group-two'))d.f.relationships.betaGroups.data.pop();
    return d.request(url,init);
  }),/Gruppe/);
});

test('only-active distinguishes a pending invitation from observed acceptance without claiming this build was installed',async()=>{
  const d=distribution();
  d.testers.set('group-one',members('NOT_INVITED','REVOKED','INVITED'));
  d.testers.set('group-two',members('INVITED','INSTALLED','ACCEPTED'));
  const report=await checkTestFlight(finalArgs,token,d.request);
  assert.equal(report.groupsWithObservedAcceptance,1);
  assert.equal(report.assignedExternalGroupsWithMembers,2);
  assert.doesNotMatch(JSON.stringify(report),/private-tester|group-one|group-two|INSTALLED|INVITED|ACCEPTED/);
});

test('uninvited, revoked, missing or contradictory tester evidence stops the final check in either group',async()=>{
  for(const id of args.slice(2)) for(const change of [
    ()=>members('REVOKED','NOT_INVITED'),()=>members(null),()=>members(token),()=>members(),
    ()=>({data:[{type:'betaGroups',id:'invalid',attributes:{state:'ACCEPTED'}}]}),
    ()=>({data:Array(2).fill(members('ACCEPTED').data[0])}),
    ()=>({...members('INVITED'),meta:{paging:{total:0}}}),
    ()=>members(...Array(51).fill('INSTALLED')),
    ()=>({...members('REVOKED'),links:{next:'https://invalid.example/'+token}})
  ]){
    const d=distribution();
    d.testers.set(id,change());
    await assert.rejects(checkTestFlight(finalArgs,token,d.request),error=>{
      assert.match(error.message,/Einladung|Testgruppe/);
      assert.doesNotMatch(error.message,/fixture|group-one|group-two|private-tester/);
      return true;
    });
    assert.deepEqual(d.groups,args.slice(2,args.indexOf(id)+1));
    assert.deepEqual(d.reads,[0]);
  }
});

test('an accepted member suffices on the first page without following a supplied link or counting other pages',async()=>{
  const d=distribution();
  d.testers.set('group-one',{...members('INSTALLED'),links:{next:'https://invalid.example/'+token},meta:{paging:{total:70}}});
  d.testers.set('group-two',members('INVITED'));
  const report=await checkTestFlight(finalArgs,token,d.request);
  assert.equal(report.groupsWithObservedAcceptance,1);
  assert.deepEqual(d.groups,args.slice(2));
  assert.deepEqual(d.reads,[0,2]);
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
    d=>d.row.relationships.buildBetaDetail.data.id=d.inventory.included.find(r=>r.id==='detail').id='other-detail',
    d=>d.row.relationships.preReleaseVersion.data.id=d.inventory.included.find(r=>r.id==='release').id='other-release',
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
