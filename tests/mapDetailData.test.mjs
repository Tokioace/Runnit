import test from 'node:test';
import assert from 'node:assert/strict';
import {detailCell,fetchMapDetails} from '../src/lib/mapDetailData.ts';

const cell='48.76,10.24';
const read=(key=cell,signal=new AbortController().signal)=>fetchMapDetails(key,signal);
const a={lat:48.761,lon:10.237},b={lat:48.761,lon:10.238},c={lat:48.762,lon:10.238},d={lat:48.762,lon:10.237};
const way=(id,tags,geometry=[a,b,c,d,a])=>({type:'way',id,tags,geometry});
const tree=(id,tags={})=>({type:'node',id,...a,tags:{natural:'tree',...tags}});
const respond=(t,elements)=>t.mock.method(globalThis,'fetch',async()=>Response.json({elements}));

test('surveyed shrubs, retaining walls and fences retain their location and bounded numeric tags',async t=>{
  respond(t,[tree(1,{natural:'shrub',diameter_crown:'2.2'}),
    way(2,{barrier:'retaining_wall',height:'1.6 m'},[a,b]),
    way(3,{barrier:'fence',height:'private text'},[b,c])]);
  const rows=await read();
  assert.deepEqual(rows.map(f=>f.properties),[{natural:'shrub',diameter_crown:'2.2'},
    {barrier:'retaining_wall',height:'1.6 m'},{barrier:'fence'}]);
  assert.deepEqual(rows[0].geometry.coordinates,[a.lon,a.lat]);
});

test('only canonical two-decimal map cells can request data, including at the map edges',async t=>{
  const fetch=respond(t,[]);
  assert.equal(detailCell(48.760821,10.237532),cell);
  assert.equal(detailCell(-.0001,-.002),'0.00,0.00');
  for(const args of [[NaN,5],[0,Infinity],[85.1,10],[0,-181],['0',0],[null,null]])
    assert.equal(detailCell(...args),undefined);
  for(const key of ['48.760,10.24','85.01,10.24','48.76,180.01','-0.00,0.00','1,2',cell+';',cell+'\n',null,{}])
    await assert.rejects(read(key),/Kartenausschnitt/);
  assert.equal(fetch.mock.callCount(),0);
  await read(detailCell(-85,-180));
  assert.match(fetch.mock.calls[0].arguments[1].body.get('data'),/\[bbox:-85,-180,-84\.9935,-179\.9935\]/);
});

test('one bounded anonymous Overpass POST for the rounded viewport only',async t=>{
  const fetch=respond(t,[]);
  assert.deepEqual(await read(detailCell(48.760821,10.237532)),[]);
  assert.equal(fetch.mock.callCount(),1);
  const [url,{signal,body,...options}]=fetch.mock.calls[0].arguments;
  assert.equal(url,'https://overpass-api.de/api/interpreter');
  assert.deepEqual(options,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'});
  assert.ok(signal instanceof AbortSignal);
  assert.deepEqual([...body.keys()],['data']);
  const query=body.get('data');
  assert.match(query,/\[timeout:10\]\[bbox:48\.7535,10\.2335,48\.7665,10\.2465\]/);
  assert.match(query,/node\[natural=tree\]/);
  assert.match(query,/out geom qt 4001;/);
  assert.doesNotMatch(query,/48\.760821|10\.237532|addr|name|user|around|account/i);
  for(const tag of ['service','path','footway','pedestrian','steps','living_street','hedge','wall','fence',
    'garden','allotments','scrub','garage','garages','carport','church','chapel','school','townhall'])
    assert.ok(query.includes(tag),tag);
});

test('only recognised raw tags and geometry survive, never addresses, names or metadata',async t=>{
  const privateTags={name:'Excluded',operator:'Excluded','addr:street':'Excluded',height:'Excluded',religion:'Excluded'};
  respond(t,[
    tree(1,{...privateTags,diameter_crown:'4.5 m',leaf_type:'broadleaved'}),
    tree(2,{diameter_crown:'Excluded',leaf_type:'Excluded'}),
    way(1,{...privateTags,highway:'service',service:'driveway',access:'private',foot:'no',tunnel:'no',bridge:'yes'},[a,b]),
    way(2,{highway:'service',service:'Excluded',access:'Excluded',foot:'Excluded'},[b,c]),
    way(3,{building:'yes',amenity:'place_of_worship',religion:'christian',name:'Excluded'}),
    way(4,{building:'yes',amenity:'townhall'}),
    way(5,{building:'yes',historic:'castle'}),
    way(6,{building:'yes',tourism:'museum'}),
    way(7,{building:'yes'}),way(8,{amenity:'school'}),way(9,{building:'yes',name:'Church'}),
  ]);
  const rows=await read();
  assert.deepEqual(rows[0],{type:'Feature',properties:{natural:'tree',diameter_crown:'4.5 m',leaf_type:'broadleaved'},
    geometry:{type:'Point',coordinates:[a.lon,a.lat]}});
  assert.deepEqual(rows[2].geometry,{type:'LineString',coordinates:[[a.lon,a.lat],[b.lon,b.lat]]});
  assert.deepEqual(rows.slice(1).map(row=>row.properties),[
    {natural:'tree'},
    {highway:'service',service:'driveway',access:'private',foot:'no',tunnel:'no',bridge:'yes'},
    {highway:'service'},
    {building:'yes',amenity:'place_of_worship',religion:'christian'},
    {building:'yes',amenity:'townhall'},
    {building:'yes',historic:'castle'},
    {building:'yes',tourism:'museum'}
  ]);
  assert.doesNotMatch(JSON.stringify(rows),/Excluded|addr|"id"/);
});

test('paths and boundaries remain lines, closed gardens and special buildings become polygons',async t=>{
  const lines=[
    ...['service','path','footway','pedestrian','steps','living_street'].map(highway=>({highway})),
    ...['hedge','wall','fence'].map(barrier=>({barrier}))
  ];
  const areas=[{natural:'scrub'},{leisure:'garden'},{landuse:'allotments'},
    ...['garage','garages','carport','church','chapel','school','townhall'].map(building=>({building}))];
  respond(t,[...lines,...areas].map((tags,i)=>way(i+1,tags,[a,d,c,b,a])));
  const rows=await read();
  assert.deepEqual(rows.map(row=>row.properties),[...lines,...areas]);
  assert.ok(rows.slice(0,lines.length).every(row=>row.geometry.type==='LineString'));
  for(const row of rows.slice(lines.length))assert.deepEqual(row.geometry,{
    type:'Polygon',coordinates:[[a,b,c,d,a].map(({lon,lat})=>[lon,lat])]
  });
});

test('a garden keeps its separately tagged fence, with no barrier inferred around other gardens',async t=>{
  respond(t,[way(1,{leisure:'garden',barrier:'fence',height:'1.4'}),way(2,{landuse:'allotments'}),
    way(3,{leisure:'garden',barrier:'hedge'},[a,b,c])]);
  const rows=await read();
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(f=>f.geometry.type),['Polygon','LineString','Polygon']);
  assert.deepEqual(rows[1].geometry.coordinates,rows[0].geometry.coordinates[0]);
  assert.deepEqual(rows[1].properties,{barrier:'fence',height:'1.4'});
  assert.deepEqual(rows[2].properties,{landuse:'allotments'});
});

test('invalid, unclosed, degenerate, self-crossing or off-cell geometry is never invented or joined',async t=>{
  const away={lat:48.9,lon:10.24};
  const bad=[[a,b,c],[a,a,b,c,a],[a,b,c,b,a],[a,c,b,d,a],[a,b,{lat:a.lat,lon:10.239},a],
    [a,null,c,a],[a,b,away,a],[a,b,{lat:'48.76',lon:10.237},a]];
  respond(t,[null,tree(-1),{...tree(1),...away},way(2,{highway:'motorway'},[a,b]),
    way(3,{highway:'pedestrian',area:'yes'}),way(4,{highway:'path'},[a,null,b]),
    ...bad.map((geometry,i)=>way(10+i,{building:'church'},geometry)),
    way(50,{barrier:'hedge'},[a,b,away,c,d]),way(50,{barrier:'hedge'},[a,b,away,c,d])]);
  const rows=await read();
  // Both clipped ends meet the northern limit, with no synthetic
  // segment along that limit or shortcut from b to c across the gap.
  assert.equal(rows.length,2);
  const [leaving,returning]=rows.map(row=>row.geometry.coordinates);
  assert.deepEqual(leaving.slice(0,-1),[[a.lon,a.lat],[b.lon,b.lat]]);
  assert.deepEqual(returning.slice(1),[[c.lon,c.lat],[d.lon,d.lat]]);
  for(const [x,y] of [leaving.at(-1),returning[0]]){
    assert.ok(x>b.lon && x<away.lon);
    assert.equal(y,48.7665);
  }
});

test('preserve the in-box part of a crossing alley and fence, even with no interior vertex',async t=>{
  const west={lat:a.lat,lon:10.23},east={lat:a.lat,lon:10.25};
  respond(t,[
    way(1,{highway:'service',service:'alley'},[west,a]),
    way(2,{barrier:'fence'},[east,west]),
    way(3,{barrier:'wall'},[west,{...west,lat:b.lat+.003}]),
    way(4,{highway:'path'},[{...east,lon:179},{...west,lon:-179}]),
    way(5,{highway:'path'},[west,{...a,lon:10.2335}])
  ]);
  const rows=await read();
  assert.deepEqual(rows.map(row=>row.geometry.coordinates),[
    [[10.2335,a.lat],[a.lon,a.lat]],
    [[10.2465,a.lat],[10.2335,a.lat]]
  ]);
  assert.equal(rows[0].properties.service,'alley');
  assert.equal(rows[1].properties.barrier,'fence');
});

test('discard failed, malformed, partial and oversized responses even without a content length',async t=>{
  const responses=[
    new Response('unavailable',{status:503}),new Response('not json'),new Response(null),
    Response.json({remark:'timeout',elements:[tree(1)]}),Response.json({elements:null}),
    Response.json({elements:Array(4001).fill(null)}),
    Response.json({elements:Array.from({length:48},(_,i)=>way(i+1,{highway:'path'},Array(512).fill(a)))}),
    Response.json({elements:[]},{headers:{'content-length':'2097153'}}),
    new Response(new ReadableStream({start(controller){
      controller.enqueue(new Uint8Array(2*1024*1024).fill(32));
      controller.enqueue(new TextEncoder().encode('{"elements":[]}'));
      controller.close();
    }})),
  ];
  let index=0;
  t.mock.method(globalThis,'fetch',async()=>responses[index++]);
  for(const _ of responses)await assert.rejects(read());
  assert.equal(index,responses.length);
});

test('abort before dispatch, on consent withdrawal and on deadline even if transport hangs',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const fetch=t.mock.method(globalThis,'fetch',()=>new Promise(()=>{}));
  const parent=new AbortController();
  await assert.rejects(read(cell,AbortSignal.abort()),/aborted/);
  assert.equal(fetch.mock.callCount(),0);
  const pending=read(cell,parent.signal);
  parent.abort();
  await assert.rejects(pending,/aborted/);
  assert.ok(fetch.mock.calls[0].arguments[1].signal.aborted);
  const deadline=read();
  t.mock.timers.tick(15000);
  await assert.rejects(deadline,/deadline/);
  assert.ok(fetch.mock.calls[1].arguments[1].signal.aborted);
});

test('withdrawing consent also cancels a blocked response body',async t=>{
  const parent=new AbortController();
  let reading,cancelled=false;
  const ready=new Promise(resolve=>{reading=resolve});
  t.mock.method(globalThis,'fetch',async()=>new Response(new ReadableStream({
    pull(){reading()},
    cancel(){cancelled=true}
  },{highWaterMark:0})));
  const pending=read(cell,parent.signal);
  await ready;
  parent.abort();
  await assert.rejects(pending,/aborted/);
  assert.equal(cancelled,true);
});
