import {test} from 'node:test'
import {getEventListeners} from 'node:events'
import assert from 'node:assert/strict'
import {selectStreetNames,isStreetName,installStreetNames} from '../src/lib/mapStreetNames.ts'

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

// The projection translates a road by exactly one pixel per unit of pan.
// Check the transform actually applied to the label before and after moveend.
function streetMap(t,editor=false){
  const state={pan:0,zoom:16,bearing:0,pitch:0,y:editor?100:300,start:-100,end:500,tools:[],id:1}
  const events={},nodes=new Set()
  const original=globalThis.document
  t.after(()=>{events.remove();if(original)globalThis.document=original;else delete globalThis.document})
  globalThis.document=Object.assign(new EventTarget(),{
    querySelector:()=>null,
    createElement:()=>({
      style:{},setAttribute(){},getContext:()=>({measureText:()=>({width:52})}),remove(){nodes.delete(this)},
      append(node){nodes.add(node);node.parentNode=this}
    })
  })
  const canvas={after(){},getBoundingClientRect:()=>({width:390,height:editor?220:600,left:0,top:0})}
  const surface={closest:()=>editor?surface:null,querySelectorAll:()=>state.tools}
  installStreetNames({
    getCanvas:()=>canvas,getCanvasContainer:()=>surface,getLayer:()=>true,setLayoutProperty(){},
    getZoom:()=>state.zoom,getBearing:()=>state.bearing,getPitch:()=>state.pitch,isMoving:()=>false,
    getRenderWorldCopies:()=>false,getCenter:()=>({lng:0,lat:0}),
    queryRenderedFeatures:()=>state.roads??(state.id==null?[]:[{id:state.id,properties:{name:'Parkallee'},layer:{id:'highway-name-major'},
      geometry:state.geometry??{type:'LineString',coordinates:[[state.start,state.y],[state.end,state.y]]}}]),
    project:([x,y])=>({x:x+state.pan,y}),unproject:([x,y])=>[x-state.pan,y],
    on:(name,fn)=>{events[name]=fn},off(){}
  },[{id:'street',source:'streets'}])
  const x=()=>Math.round(parseFloat([...nodes][0]?.style.transform.slice('translate('.length)))
  const pan=value=>{
    state.pan=value
    events.move()
    const moving=x()
    events.moveend()
    return [moving,x()]
  }
  events.idle()
  return {state,pan,x,events}
}

test('a single label fits along a lightly curved street made entirely of short stretches',t=>{
  const {state,pan,x}=streetMap(t)
  state.geometry={type:'LineString',coordinates:[[140,300],[159,301],[179,302],[194,302],[212,301],[230,300]]}
  pan(0)
  const centre=x()
  assert.ok(centre>=170&&centre<=200)
  assert.deepEqual(pan(7),[centre+7,centre+7])
  state.geometry.coordinates.reverse()
  pan(0)
  assert.ok(x()>=170&&x()<=200)
})

test('a label can cross an unambiguous exact join, never an offset, renamed or branching way',t=>{
  const {state,pan,x}=streetMap(t)
  const line=(id,a,b,name='Avenue')=>({id,properties:{name},layer:{id:'major'},
    geometry:{type:'LineString',coordinates:[[a,300],[b,300]]}})
  state.roads=[line(1,150,185),line(2,225,185)]
  pan(0)
  const centre=x()
  assert.ok(centre>=180&&centre<=195)
  assert.deepEqual(pan(8),[centre+8,centre+8])
  for(const tails of [[line(2,185.01,225)],[line(2,185,225,'Weg')],[line(2,185,225),line(3,185,230)]]){
    state.roads=[line(1,150,185),...tails]
    pan(0)
    assert.ok(Number.isNaN(x()))
  }
})

test('street labels do not bridge a break, a sharp corner or a switchback',t=>{
  const {state,pan,x}=streetMap(t)
  for(const coordinates of [[[140,300],[180,300],[180,352]],
    [[140,300],[179,300],[160,300],[204,300]],[[140,300],[167,311],[205,300]]]){
    state.geometry={type:'LineString',coordinates}
    pan(0)
    assert.ok(Number.isNaN(x()))
  }
  state.geometry={type:'MultiLineString',coordinates:[[[140,300],[170,300]],[[172,300],[208,300]]]}
  pan(0)
  assert.ok(Number.isNaN(x()))
})

for(const editor of [false,true])test('street anchor follows small pans through moveend in '+(editor?'editor':'main map'),t=>{
  const {x,pan,state,events}=streetMap(t,editor)
  const centre=x()
  assert.ok(Number.isFinite(centre))
  assert.deepEqual(pan(12),[centre+12,centre+12])
  events.sourcedata({sourceId:'streets'})
  events.idle()
  assert.equal(x(),centre+12)
  assert.deepEqual(pan(25),[centre+25,centre+25])
  assert.deepEqual(pan(50),[centre+50,centre])
  assert.deepEqual(pan(150),[centre+100,centre])
  for(const key of ['zoom','pitch','bearing']){
    state[key]+=1
    assert.deepEqual(pan(state.pan+5),[centre+5,centre])
  }
})

test('a tilted short editor can use the clear upper strip while keeping the route and controls free',t=>{
  const {x,state,pan}=streetMap(t,true)
  state.pitch=58
  state.y=36
  const box=(left,top,right,bottom)=>({classList:{contains:()=>false},getBoundingClientRect:()=>({left,top,right,bottom})})
  state.tools=[box(0,0,85,58),box(280,0,390,220),box(0,60,390,220)]
  pan(0)
  assert.ok(x()>115 && x()<250)
  state.tools.push(box(85,0,280,60))
  pan(0)
  assert.ok(Number.isNaN(x()))
})

test('moving an overlay onto a label on a stationary map moves only the label',t=>{
  const {x,state,events}=streetMap(t)
  const centre=x()
  state.tools=[{classList:{contains:()=>false},getBoundingClientRect:()=>({left:centre-26,right:centre+26,top:274,bottom:326})}]
  document.dispatchEvent(new Event('runnit:map-overlay'))
  assert.ok(Math.abs(x()-centre)>50)
  events.remove()
  assert.equal(getEventListeners(document,'runnit:map-overlay').length,0)
})

test('street anchors yield to changed sections, occlusion and loss of tiles',t=>{
  const {x,pan,state}=streetMap(t)
  const centre=x()
  state.end-=50
  assert.deepEqual(pan(10),[centre+10,centre])
  state.id=2
  assert.deepEqual(pan(15),[centre+5,centre])
  state.tools=[{classList:{contains:()=>false},getBoundingClientRect:()=>({left:centre-5,right:centre+5,top:280,bottom:315})}]
  pan(20)
  assert.ok(Math.abs(x()-centre)>45)
  state.y=5
  pan(25)
  assert.ok(Number.isNaN(x()))
  state.tools=[]
  state.y=300
  pan(30)
  assert.equal(x(),centre)
  state.id=null
  pan(35)
  assert.ok(Number.isNaN(x()))
})
