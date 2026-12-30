// Reproducible, fictional WebGL fixture shared by the Street map tests.
// A test may intercept a failing resource first, then delegate the rest.
import assert from 'node:assert/strict'
import {GeoJSONVT} from '@maplibre/geojson-vt'
import {fromGeojsonVt} from '@maplibre/vt-pbf'
import {cityBlocks} from './qa-city-blocks.mjs'

function district(center,alley,labels,quarters,neighborhood){
  const xy=([x,y])=>[center.longitude+x/(111195*Math.cos(center.latitude*Math.PI/180)),center.latitude+y/111195]
  const layers={}
  let id=0,seed=2206
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  function feature(layer,points,properties={},area=true){
    const coords=points.map(xy)
    const geometry=area?{type:'Polygon',coordinates:[[...coords,coords[0]]]}:{type:'LineString',coordinates:coords}
    ;(layers[layer]??=[]).push({type:'Feature',id:++id,geometry,properties})
  }
  const road=(kind,points)=>{
    feature('transportation',points,{class:kind},false)
    if(!labels)return
    // Fictional names stay in the local test tiles, attached to real line geometry.
    const [[x,y],[x2]]=points
    const ew=['Seestraße','Bergweg','Sonnenallee','Hafenstraße','Am Stadtpark','Brückenstraße','Wiesenweg']
    const ns=['Nordring','Lindenweg','Uferweg','Parkallee','Gartenstraße','Rosenweg','Kirchstraße']
    const name=quarters&&x===x2&&x===102?'Cityring':
      quarters&&kind==='path'&&x<0?'Hafenpromenade':
      kind==='path'?(x<-80?'Uferweg':'Seeweg'):x===x2?ns[(x/102+17)%7]:ew[((y+26)/90+17)%7]
    feature('transportation_name',points,{class:kind,name},false)
  }
  const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
  const river=y=>quarters?-103+19*Math.sin(y/96):-84+32*Math.sin(y/96)
  const bank=offset=>Array.from({length:201},(_,i)=>[river(i*12-1000)+offset,i*12-1000])
  feature('landuse',box(-1000,-1000,2000,2400),{class:'residential'})
  feature('water',[...bank(-17),...bank(17).reverse()],{class:'river'})
  for(const d of [-24,24])road('path',bank(d))
  for(let i=-9;i<=9;i++){
    const x=i*102
    if(i!==-1)road(i===0?'primary':'minor',[[x,-1000],[x,1400]])
    for(let j=-10;j<=14;j++){
      const y=j*90-26
      if(i===0&&j%3===0)road('primary',[[-1000,y],[1000,y]])
      else if(i===0)for(const d of [-1,1])road('minor',[[d*1000,y],[river(y)+d*23,y]])
      if(i===-1||i===-2)continue
      const core=quarters&&i>=0&&i<3&&j>=-2&&j<=4
      if((i===0&&j===1)||(!core&&rand()<.09)){
        feature('park',box(x+8,y+7,86,76))
        road('path',[[x,y+20],[x+38,y+24],[x+73,y+72],[x+102,y+60]])
        continue
      }
      for(let k=0;k<3;k++)for(let m=0;m<2;m++){
        const w=17+rand()*9,h=20+rand()*11
        const base=x+10+k*28+rand()*2, south=y+10+m*37+rand()*2
        const footprint=box(base,south,w,h)
        if(rand()<.4)footprint.splice(2,1,[base+w,south+h*.52],[base+w*.54,south+h*.52],[base+w*.54,south+h])
        const height=core ? Math.floor((i===0?22:34)+rand()*(i===0?16:37)):Math.floor(8+rand()**3*47)
        feature('building',footprint,{render_height:height,render_min_height:0})
      }
    }
  }
  if(quarters){
    // At the normal GPS camera the river lies west, the park north-east,
    // and a tall business district extends east. The production renderer
    // receives only ordinary footprints and heights, no styling flags.
    for(let j=-4;j<=8;j++)for(let row=0;row<2;row++){
      const y=j*90-15+row*36
      const x=river(y+13)+37
      feature('building',box(x,y,23,26),{render_height:32+Math.floor(rand()*20),render_min_height:0})
    }
  }
  if(alley){
    // Two attached rows on a four-metre lane. The fixture never moves GPS
    // or injects a fake Runner. The regular district is unchanged.
    layers.building=layers.building.filter(f=>f.geometry.coordinates[0].every(([x,y])=>
      Math.abs(x-center.longitude)>.0017 || Math.abs(y-center.latitude)>.0011))
    layers.transportation=layers.transportation.filter(f=>f.geometry.coordinates.some(([x])=>x!==center.longitude))
    road('path',[[0,-154],[0,152]])
    for(const side of [-1,1]) for(let i=-5;i<6;i++)for(let j=0;j<3;j++){
      const x=side*(2+j*33)-(side===1?0:26)
      feature('building',box(x,20*i-9,26,20),{render_height:98,render_min_height:0})
    }
  }
  // Two simultaneous software renderers only need a local neighborhood
  // for the hand-off tests. Retain the same road network and nearby lots.
  if(neighborhood)layers.building=layers.building.filter(f=>{
    const [lon,lat]=f.geometry.coordinates[0][0]
    return Math.abs(lon-center.longitude)<.002 && Math.abs(lat-center.latitude)<.002
  })
  return indexesFor(layers)
}
function indexesFor(layers){
  return Object.entries(layers).map(([name,features])=>[name,new GeoJSONVT({type:'FeatureCollection',features},{maxZoom:16})])
}
const fill=(id,layer)=>({id,type:'fill',source:'openmaptiles','source-layer':layer})
const roads=(kind,width)=>[true,false].map(casing=>({
  id:'road_'+kind+(casing?'_case':''),type:'line',source:'openmaptiles','source-layer':'transportation',
  filter:['==',['get','class'],kind],layout:{'line-join':'round','line-cap':'round'},
  paint:{'line-width':['interpolate',['exponential',2],['zoom'],13,1,16,width+(casing?2:0)]}
}))

// A fictional coastline for the no-fix camera (zoom 2). The local district
// covers only a few city blocks and is invisible at that scale. Never add
// a runner, location marker or GPS fix to represent this reference view.
function overviewWater(){
  const coast=[[-75,77],[-30,77],[-28,66],[-18,60],[-20,53],[-29,45],[-18,40],
    [-10,42],[-12,34],[-6,30],[3,33],[12,27],[24,32],[17,39],[25,44],
    [40,35],[35,22],[22,20],[12,12],[0,9],[-6,14],[-20,12],[-14,1],
    [-6,-5],[2,-3],[8,-13],[21,-16],[26,-26],[12,-34],[5,-32],
    [-2,-44],[12,-58],[-15,-67],[-75,-67],[-75,77]]
  return new GeoJSONVT({type:'Feature',properties:{class:'ocean'},
    geometry:{type:'Polygon',coordinates:[coast]}},{maxZoom:5})
}

export function createDistrict(origin,center,{overview=false,alley=false,labels=false,archive,neighborhood=false,quarters=process.argv.includes('--quarters'),
  places=process.argv.includes('--places')}={}){
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const indexes=archive?indexesFor(archive.layers):places?indexesFor(cityBlocks(center)):district(center,alley&&!quarters,labels,quarters,neighborhood)
  const world=overview?overviewWater():null
  const style={version:8,name:'QA district',sources:{
    openmaptiles:{type:'vector',attribution:'RUNNIT · Synthetische Vektorkarte',tiles:[origin+'/qa/{z}/{x}/{y}.pbf'],minzoom:overview?0:13,maxzoom:16}
  },layers:[{id:'background',type:'background'},fill('landuse_residential','landuse'),fill('park','park'),
    fill('water','water'),fill('building','building'),...roads('path',2),...roads('minor',6),...roads('primary',11)]}
  if(archive){
    style.sources.openmaptiles.attribution='© OpenStreetMap · Monaco 2012'
    style.layers[1].id='park-landuse'
  }else if(places){
    style.layers[1].filter=['==',['get','class'],'residential']
    style.layers.splice(2,0,fill('landcover_wood','landcover'),{
      ...fill('landuse_pitch','landuse'),filter:['!=',['get','class'],'residential']
    })
  }
  // Match Liberty's three name layers. MapLibre rasterises fonts locally in this test.
  if(labels||places)for(const [kind,id,minzoom] of [['path','path',15.5],['minor','minor',15],['primary','major',12.2]])style.layers.push({
    id:'highway-name-'+id,type:'symbol',source:'openmaptiles','source-layer':'transportation_name',minzoom,
    filter:['==',['get','class'],kind],layout:{'symbol-placement':'line','text-field':['get','name'],
      'text-font':['Noto Sans Regular'],'text-size':13,'text-rotation-alignment':'map'},
    paint:kind==='path'?{'text-color':'hsl(30,23%,62%)','text-halo-color':'#f8f4f0','text-halo-width':.5}
      :{'text-color':'#666','text-halo-blur':.5,'text-halo-width':1}
  })
  const fixture={style,tiles:0,buildings:0,coasts:0,handle}
  function handle(route){
    const url=new URL(route.request().url())
    if(url.href==='https://tiles.openfreemap.org/styles/liberty')
      return route.fulfill({json:style,headers:{'access-control-allow-origin':origin}})
    if(url.origin!==origin)return route.abort()
    const tile=url.pathname.match(/^\/qa\/(\d+)\/(\d+)\/(\d+)\.pbf$/)
    if(tile){
      const layers={}
      if(world&&Number(tile[1])<=5){
        const water=world.getTile(...tile.slice(1).map(Number))
        if(water){
          layers.water=water
          fixture.coasts+=water.features.length
        }
      }else if(Number(tile[1])>=13)for(const [name,index] of indexes){
        const part=index.getTile(...tile.slice(1).map(Number))
        if(part)layers[name]=part
      }
      fixture.tiles++
      fixture.buildings+=layers.building?.features.length??0
      return route.fulfill({contentType:'application/x-protobuf',body:Buffer.from(fromGeojsonVt(layers,{version:2,extent:4096}))})
    }
  }
  return fixture
}
