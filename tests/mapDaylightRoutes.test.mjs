import { test } from 'node:test'
import assert from 'node:assert/strict'
import { styleDaylight, syncBuildings } from '../src/lib/mapDaylight.ts'
import { installLanes, paintDetails } from '../src/lib/mapDetailLayers.ts'
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { routePins } from '../src/street/mapPins.ts'

test('pending pins are independent from a routed curve and use snapped ends once available', () => {
  const stops = [[0,0],[0.001,0.001],[0.002,0]]
  const path = [[0.00001,0],[0.0005,0.0005],[0.001,0.001],[0.0017,0.0004],[0.002,0.00001]]
  assert.deepEqual(routePins([],stops,true).pins.map(p => p.point), stops)
  const {pins} = routePins(path,stops,true)
  assert.deepEqual(pins.map(p => p.point), [path[0],stops[1],path[4]])
  assert.deepEqual(pins.map(p => p.index), [0,1,2])
  assert.deepEqual(stops[0], [0,0])
  assert.deepEqual(routePins(path,path,false).pins.map(p => p.label), ['A','B'])
  const loop = [...stops,stops[0]]
  assert.deepEqual(routePins(loop,loop,true).pins.map(p => p.label), ['A/B','1','2'])
  assert.equal(routePins(loop,loop,true).loop, true)
})

test('daylight reuses the loaded vector tiles and shows only one building layer in 3D', () => {
  const layers = [{id:'legacy',type:'fill-extrusion','source-layer':'building'},{id:'labels',type:'symbol'}]
  const visibility = new Map()
  let pitch = 46
  const map = {
    getStyle:() => ({layers}), setLight() {},
    getSource:id => id === 'openmaptiles' ? {} : undefined,
    getLayer:id => layers.find(l => l.id === id),
    getPitch:() => pitch,
    setLayoutProperty(id,key,value) { assert.equal(key,'visibility'); visibility.set(id,value) },
    addLayer(layer,before) {
      assert.equal(before, 'labels')
      assert.equal(layer.source, 'openmaptiles')
      assert.equal(layer['source-layer'], 'building')
      if (layer.id === 'runnit-building-shadow') {
        assert.equal(layer.type, 'fill')
        layers.push(layer)
        return
      }
      assert.equal(layer.type, 'fill-extrusion')
      assert.ok(JSON.stringify(layer.paint['fill-extrusion-height']).includes('render_height'))
      layers.push(layer)
    },
  }
  styleDaylight(map)
  styleDaylight(map)
  assert.equal(layers.length, 4)
  assert.equal(visibility.get('legacy'),'none')
  pitch = 0
  syncBuildings(map)
  assert.equal(visibility.get('runnit-3d-buildings'),'none')
  assert.equal(visibility.get('runnit-building-shadow'),'none')
  pitch = 46
  syncBuildings(map)
  assert.equal(visibility.get('runnit-3d-buildings'),'visible')
})

test('Street replaces Liberty roofs, walls and outlines with a single skyline and clean flat plans',()=>{
  const building={'source-layer':'building',source:'openmaptiles'}
  const layers=[
    {id:'background',type:'background'},
    {...building,id:'footprints',type:'fill'},
    {...building,id:'building-outline',type:'line'},
    {...building,id:'legacy-3d',type:'fill-extrusion'},
    {id:'road-main',source:'openmaptiles','source-layer':'transportation',type:'line',paint:{'line-width':6}},
    {id:'street-labels',type:'symbol'},
  ]
  let pitch=46
  const map={
    getStyle:()=>({layers:layers.slice()}), setLight(){},setSky(){},
    getSource:id=>id==='openmaptiles'?{}:undefined,
    getLayer:id=>layers.find(layer=>layer.id===id),
    getPitch:()=>pitch,
    setLayoutProperty(id,key,value){(this.getLayer(id).layout??={})[key]=value},
    setPaintProperty(id,key,value){(this.getLayer(id).paint??={})[key]=value},
    addLayer(layer,before){
      assert.equal(this.getLayer(layer.id),undefined)
      const index=before?layers.findIndex(l=>l.id===before):layers.length
      assert.ok(index>=0)
      layers.splice(index,0,layer)
    },
  }
  styleDaylight(map,true)
  styleDaylight(map,true)
  const sites=map.getLayer('runnit-tower-sites')
  const skyline=map.getLayer('runnit-skyline')
  assert.equal(sites.source,'openmaptiles')
  assert.equal(sites['source-layer'],'building')
  assert.equal(sites.type,'fill')
  assert.equal(sites.paint['fill-opacity'],0)
  assert.equal(skyline.type,'custom')
  assert.equal(skyline.renderingMode,'3d')
  assert.ok(layers.indexOf(skyline)<layers.indexOf(map.getLayer('street-labels')))
  assert.equal(map.getLayer('runnit-building-shadow'),undefined)
  assert.equal(map.getLayer('runnit-3d-buildings'),undefined)
  for(pitch of [0,46]){
    syncBuildings(map)
    assert.equal(sites.paint['fill-opacity']>0,pitch===0)
    assert.deepEqual(layers.filter(l=>l['source-layer']==='building' && l.layout?.visibility!=='none'),[sites])
    assert.notEqual(map.getLayer('road-main').layout?.visibility,'none')
    assert.notEqual(map.getLayer('street-labels').layout?.visibility,'none')
    assert.equal(map.getLayer('runnit-skyline'),skyline)
  }
})

test('a mapped tree or shrub stays on the 2D plan and leaves its place to the 3D model when tilted',()=>{
  let pitch=0
  const layers=new Map([['runnit-skyline',{}],['runnit-tower-sites',{}]])
  const data=[]
  const map={
    getStyle:()=>({layers:[]}),getPitch:()=>pitch,getLayer:id=>layers.get(id),
    getSource:()=>data.length?{setData:value=>data.push(value)}:undefined,
    addSource:(_id,{data:value})=>data.push(value),addLayer:l=>layers.set(l.id,l),
    setLayoutProperty(id,key,value){layers.get(id).layout[key]=value},
    setPaintProperty(){},
  }
  const tree={type:'Feature',properties:{natural:'tree'},geometry:{type:'Point',coordinates:[7.4135,43.7322]}}
  paintDetails(map,[tree])
  const plan=layers.get('runnit-osm-trees')
  assert.equal(plan?.type,'circle')
  assert.equal(plan.source,'runnit-osm-details')
  assert.equal(plan.layout.visibility,'visible')
  assert.ok(JSON.stringify(plan.filter).includes('shrub'))
  for(pitch of [50,0]){
    syncBuildings(map)
    assert.equal(plan.layout.visibility,pitch?'none':'visible')
  }
  assert.deepEqual(data[0].features,[tree])
  paintDetails(map,[])
  assert.deepEqual(data[1].features,[])
})

test('only mapped stairs get crossbars and restricted paths keep separate markings',()=>{
  const layers=[]
  const map={getLayer:id=>layers.find(l=>l.id===id),addLayer:l=>layers.push(l)}
  installLanes(map,'tiles')
  installLanes(map,'local',undefined,true)
  const sources={tiles:{type:'vector',tiles:[]},local:{type:'geojson',data:{type:'FeatureCollection',features:[]}}}
  assert.deepEqual(validateStyleMin({version:8,sources,layers}).map(e=>e.message),[])
  for(const [prefix,properties] of [['runnit-lane',{class:'path',subclass:'steps'}],['runnit-osm-lane',{highway:'steps'}]]){
    const filter=name=>featureFilter(map.getLayer(prefix+'-'+name).filter,'filter').filter
    const steps=filter('steps'),limited=filter('restricted')
    const check=(tags,type=2)=>[steps,limited].map(fn=>fn({zoom:18},{type,properties:tags}))
    assert.deepEqual(check(properties),[true,false])
    assert.deepEqual(check({highway:'footway'}),[false,false])
    for(const restriction of [{access:'private'},{foot:'permit'},{foot:'customers'},{service:'driveway'}])
      assert.deepEqual(check({...properties,...restriction}),[false,true])
    for(const special of [{bridge:'yes'},{tunnel:'building_passage'},{brunnel:'tunnel'}])
      assert.deepEqual(check({...properties,...special}),[false,false])
    assert.deepEqual(check(properties,3),[false,false])
  }
})

test('street surface patterns are reproducible, opaque and reused per style', async () => {
  const {mapFinish,registerFinish} = await import('../src/lib/mapSurfaces.ts')
  const atlas = new Map()
  const map = {
    hasImage: id => atlas.has(id),
    addImage(id, image) {
      assert.equal(atlas.has(id),false)
      atlas.set(id,image)
    }
  }
  let bytes = 0
  for (const material of ['water','meadow','grass']) {
    const id = registerFinish(map, material)
    assert.equal(registerFinish(map,material),id)
    const image = atlas.get(id)
    assert.deepEqual(mapFinish(material),image)
    assert.equal(image.data.length,4*image.width*image.height)
    assert.ok(image.data.every((v,i) => i%4!==3 || v===255))
    bytes += image.data.byteLength
  }
  assert.equal(atlas.size,3)
  assert.ok(bytes <= 144*1024)
})
