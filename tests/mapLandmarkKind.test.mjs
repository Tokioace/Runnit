import {test} from 'node:test'
import assert from 'node:assert/strict'
import {landmarkKind} from '../src/lib/mapLandmarkKind.ts'

function check(layer,cases){
  for(const [properties,expected] of cases){
    assert.equal(landmarkKind(Object.freeze(properties),layer),expected,layer+' '+JSON.stringify(properties))
  }
}

test('only an explicit garage, garage row or carport on the building layer represents a garage',()=>{
  check('building',[
    [{building:'garage'},'garage'],[{building:' garages '},'garage'],[{building:'Carport'},'garage'],
    [{class:'garage'},'garage'],[{class:'building',subclass:'garages'},'garage'],
    [{building:'yes',name:'Garage'}],[{building:'parking'}],[{amenity:'parking',parking:'garage_boxes'}],
    [{class:'shed',render_height:3}],[{class:'shop',subclass:'garage'}],
    [{building:'house',name:'Mit Garage'},'house']
  ])
  for(const layer of ['poi','landuse','transportation'])check(layer,[
    [{class:'garages'}],[{building:'garage'}],[{class:'building',subclass:'carport'}],
    [{class:'parking',name:'Carport'}]
  ])
})

test('landuse sports surfaces stay separate from roads, recreation and railway lines',()=>{
  check('landuse',[
    [{class:'stadium'},'stadium'],[{class:'pitch'},'pitch'],[{class:'track'},'track'],
    [{class:'sports_hall'},'sports_hall'],[{class:'playground'}],[{class:'railway'}],
    [{class:'sports_centre'}],[{class:'commercial',name:'Olympiastadion'}],
  ])
  check('transportation',[
    [{class:'track'}],[{class:'track',name:'Laufbahn'}],[{class:'rail',subclass:'station'}],
    [{class:'path',subclass:'platform'}],
  ])
})

test('a stadium POI can also mean a sport, whereas a pitch subclass describes the game',()=>{
  check('poi',[
    [{class:'stadium',subclass:'stadium'},'stadium'],
    [{class:'stadium',subclass:'soccer'}],[{class:'stadium',subclass:'american_football'}],
    [{class:'pitch',subclass:'soccer'},'soccer'],[{class:'pitch',subclass:'tennis'},'tennis'],
    [{class:'pitch',subclass:'athletics'},'pitch'],
    [{class:'athletics',subclass:'athletics'}],[{class:'sports_centre',name:'Olympiapark'}],
    [{class:'sports_centre',subclass:'sports_centre',name:'Dreifachsporthalle Nord'},'sports_hall'],
    [{class:'sports_centre','name:en':'West Sports Hall'},'sports_hall'],
    [{class:'shop',subclass:'sports',name:'Sporthalle Nord'}],
    [{class:'swimming',subclass:'swimming_area'}],[{class:'swimming',subclass:'swimming'}],
    [{class:'swimming_pool',subclass:'swimming_pool'},'pool'],
  ])
  check('water',[[{class:'swimming_pool'},'pool'],[{class:'lake',name:'Swimming Pool'}]])
})

test('administrative, educational and healthcare POIs require the specific matching type',()=>{
  check('poi',[
    [{class:'town_hall',subclass:'townhall'},'townhall'],
    [{class:'town_hall',subclass:'community_centre'}],[{class:'town_hall',subclass:'public_building'}],
    [{class:'town_hall',subclass:'courthouse',name:'Altes Rathaus'}],
    [{class:'school',subclass:'school'},'school'],[{class:'school',subclass:'kindergarten'}],
    [{class:'college',subclass:'university'},'university'],[{class:'college',subclass:'college'}],
    [{class:'office',subclass:'university'}],[{class:'office',subclass:'government'}],
    [{class:'hospital',subclass:'hospital'},'hospital'],[{class:'hospital',subclass:'nursing_home'}],
    [{class:'hospital',subclass:'clinic'}],
  ])
  check('landuse',[
    [{class:'school'},'school'],[{class:'university'},'university'],[{class:'hospital'},'hospital'],
    [{class:'college'}],[{class:'kindergarten'}],[{class:'parking',subclass:'underground'}],
  ])
})

test('worship POIs retain their own faith and only compatible names identify churches and chapels',()=>{
  const place={class:'place_of_worship'}
  check('poi',[
    [place,'worship'],[{...place,subclass:'christian'},'church'],
    [{...place,subclass:'christian',name:'Maria-Hilf-Kapelle'},'chapel'],
    [{...place,name_de:'Stadtkirche St. Jakob'},'church'],
    [{...place,'name:en':'Abbey Chapel'},'chapel'],
    [{...place,subclass:'muslim',name:'Alte Kirche'},'worship'],
    [{...place,subclass:'jewish'},'worship'],[{...place,name:'Kirchenplatz'},'worship'],
    [{class:'office',subclass:'religion',name:'Kirche'}],[{name:'Marienkirche'}],
  ])
})

test('only specific railway stations and historic or museum features qualify',()=>{
  check('poi',[
    [{class:'railway',subclass:'station'},'station'],[{class:'railway',subclass:'halt'}],
    [{class:'railway',subclass:'tram_stop'}],[{class:'railway',subclass:'subway'}],
    [{class:'bus',subclass:'bus_station'}],[{class:'aerialway',subclass:'station'}],
    [{class:'entrance',subclass:'train_station_entrance'}],
    [{class:'castle',subclass:'castle'},'castle'],[{class:'castle',subclass:'ruins'}],
    [{class:'museum',subclass:'museum'},'museum'],[{class:'monument',subclass:'monument'},'monument'],
    [{class:'attraction',subclass:'viewpoint',name:'Castle Museum'}],
  ])
})

test('woodland comes from actual mapped cover, never from a park or forest name',()=>{
  check('landcover',[
    [{class:'wood',subclass:'forest'},'forest'],[{class:'wood',subclass:'wood'},'forest'],
    [{class:'wood'},'forest'],[{class:'wood',subclass:'grass'}],[{class:'grass',subclass:'park'}],
    [{class:'grass',subclass:'scrub'}],[{class:'farmland',subclass:'orchard'}],
  ])
  check('park',[[{class:'national_park',name:'Schwarzwald'}],[{class:'nature_reserve'}]])
  check('landuse',[[{class:'forest'},'forest'],[{class:'park'}]])
  check('poi',[[{class:'office',subclass:'forestry'}],[{class:'park',name:'Stadtwald'}]])
})

test('building heights and plain residential zoning never imply the dwelling type',()=>{
  check('landuse',[[{class:'residential'},'residential']])
  check('building',[
    [{render_height:8,render_min_height:0,colour:'#d1a42b',hide_3d:false}],
    [{render_height:53,name:'Rathaus'}],[{building:'yes',name:'Sporthalle'}],
    [{building:'house'},'house'],[{building:'detached',render_height:19},'house'],
    [{class:'apartments',render_height:4},'apartments'],[{building:'apartments'},'apartments'],
    [{building:'residential'},'residential'],[{building:'terrace'},'terrace'],
    [{building:'house',name:'Zum Stadttor',class:'residential'},'house'],
    [{building:'chapel'},'chapel'],[{building:'church'},'church'],[{building:'mosque'},'worship'],
    [{building:'sports_hall'},'sports_hall'],[{building:'train_station'},'station'],
    [{building:'yes',amenity:'townhall'},'townhall'],[{building:'yes',tourism:'museum'},'museum'],
    [{building:'yes',leisure:'swimming_pool'},'pool'],[{building:'yes',historic:'castle'},'castle'],
  ])
  check('poi',[[{}],[{class:123,name:'Museum'}],[{class:['museum']}],[{class:'unknown',subclass:'church'}]])
  check('unknown',[[{class:'stadium',name:'Stadion'}],[{class:'church'}],[{building:'house'}]])
})
