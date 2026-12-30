import {test} from 'node:test'
import assert from 'node:assert/strict'
import {selectStreetNames,isStreetName} from '../src/lib/mapStreetNames.ts'

test('only named roads, paths and streets, never highway shields or unrelated labels',()=>{
  const field=['coalesce',['get','name_en'],['get','name']]
  const text={type:'symbol',source:'openmaptiles','source-layer':'transportation_name',
    layout:{'symbol-placement':'line','text-field':field,'text-font':['Noto Sans Regular']}}
  const names=['highway-name-major','highway-name-minor','highway-name-path']
  const layers=[...names.map(id=>({...text,id})),
    {...text,id:'road_shield_us',layout:{...text.layout,'text-field':['get','ref']}},
    {...text,id:'highway-shield-non-us',layout:{...text.layout,'symbol-placement':['step',['zoom'],'point',11,'line']}},
    {...text,id:'route-icon',layout:{...text.layout,'icon-image':'road-sign'}},
    {...text,id:'restaurant','source-layer':'poi'}]
  assert.deepEqual(layers.filter(isStreetName).map(l=>l.id),names)
})

test('one visible name per street across duplicate tiles, casing and Unicode forms',()=>{
  const option=(name,left,score)=>({name,box:{top:50,bottom:68,left,right:left+60},score})
  const options=[option('Brückenstraße',90,1),option('BRÜCKENSTRAẞE',160,2),
    option('Brückenstraße'.normalize('NFD'),230,3),option('Brückenstraße',300,4),
    option('Stadtplatz',125,5),option('Parkallee',380,6)]
  const reserved=[{left:10,right:100,top:40,bottom:66}]
  const chosen=selectStreetNames(options,reserved,5)
  assert.deepEqual(chosen.map(t=>t.name),['BRÜCKENSTRAẞE','Parkallee'])
  assert.deepEqual(selectStreetNames(options,[],1).map(t=>t.name),['Brückenstraße'])
})
