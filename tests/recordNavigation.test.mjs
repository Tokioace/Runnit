import test from 'node:test'
import assert from 'node:assert/strict'
import {recordSelection,recordDestinations,recordPath,isRecordLoginTarget,invalidRankingDistance} from '../src/lib/recordNavigation.ts'

test('old records and classic links retain their starting view',()=>{
  assert.deepEqual(recordSelection('?classic=1'),{tab:'rivals',distance:50})
  assert.deepEqual(recordSelection('?classic=1&tab=records&distance=100'),{tab:'records',distance:100})
  assert.deepEqual(recordSelection('?view=records&distance=60'),{tab:'records',distance:60})
  assert.deepEqual(recordSelection('?view=records&tab=other&distance=900'),{tab:'records',distance:50})
})

test('retired or ambiguous distances must leave the page before any ranking read',()=>{
  for(const query of ['distance=75','view=records&distance=75','classic=1&distance=%37%35',
    'distance=60&distance=75','distance=75&distance=60','distance=','distance=050','distance=900'])
    assert.equal(invalidRankingDistance(new URLSearchParams(query)),true,query)
  for(const query of ['','view=records','distance=50','distance=60','distance=100'])
    assert.equal(invalidRankingDistance(new URLSearchParams(query)),false,query)
  for(const tab of ['rivals','ladder','records']){
    assert.equal(recordPath(tab,75),'/leaderboard')
    assert.deepEqual(recordDestinations(tab,75),{login:'/login?next=%2Fleaderboard',duel:'/map'})
  }
})

test('all record views survive reload without carrying private query values',()=>{
  for(const tab of ['rivals','ladder','records'])for(const distance of [50,60,100]){
    const path=recordPath(tab,distance)
    const selection=recordSelection(path.slice(path.indexOf('?'))+'&invite=private&lat=3&next=other')
    assert.deepEqual(selection,{tab,distance})
    assert.equal(recordPath(selection.tab,selection.distance),path)
    const {login,duel}=recordDestinations(selection.tab,selection.distance)
    const target=new URL(login,'https://test.invalid').searchParams.get('next')
    assert.equal(duel,'/map?distance='+distance)
    if(tab==='records')assert.equal(target,'/leaderboard?distance='+distance)
    else{
      assert.equal(target,'/leaderboard?view=records&tab='+tab+'&distance='+distance)
      assert.ok(isRecordLoginTarget(target))
    }
    assert.doesNotMatch(login+duel,/private|invite|75|lat=/)
  }
})

test('only exact public ranking links for active distances can return through login',()=>{
  const path=recordPath('rivals',100)
  for(const unsafe of ['//example.org'+path,'https://example.org'+path,path+'#other',path+'&distance=50',
    path+'&next=/map',path+'&invite=x',path+'\n',encodeURIComponent(path),path.replace('100','0100'),
    recordPath('records',60),recordPath('ladder',60).replace('60','75'),path.replace('100','75'),path.replace('rivals','../map')])
    assert.equal(isRecordLoginTarget(unsafe),false,unsafe)
})
