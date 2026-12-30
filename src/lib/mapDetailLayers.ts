import type {GeoJSONSource,Map as GLMap,ExpressionSpecification as Expr} from 'maplibre-gl'
import type {Feature} from 'geojson'
import {mapNight} from './mapSolar.ts'
import {lightMapDetails} from './mapTwilight.ts'

export const DETAIL_SOURCE='runnit-osm-details'
export const PLAN_TREES='runnit-osm-trees'
const current=new WeakMap<GLMap,Feature[]>()
const none:Feature[]=[]
export const mapDetails=(map:GLMap)=>current.get(map)??none

// The extra strokes use only source geometry. They have no names, routing,
// tap targets, hosting permissions or ability to start a GPS measurement.
export function installLanes(map:GLMap,source:string,before?:string,extra=false){
  const prefix=extra?'runnit-osm-lane':'runnit-lane'
  const fields=(key:string,values:string[]):Expr=>['in',['get',key],['literal',values]]
  const path=['path','footway','pedestrian','steps','cycleway']
  const service=['service','living_street','alley','driveway','parking_aisle']
  const foot:Expr=['any',fields('class',path),fields('highway',path),fields('subclass',path)]
  const minor:Expr=['any',fields('class',service),fields('highway',service),fields('service',service)]
  const limits=['private','no','customers','delivery','permit','destination','residents','agricultural','forestry','emergency','limited','discouraged','use_sidepath']
  const restricted:Expr=['any',fields('access',limits),fields('foot',limits),
    fields('service',['driveway','parking_aisle'])]
  const filter:Expr=['all',['==',['geometry-type'],'LineString'],['any',foot,minor],
    ['!',fields('brunnel',['tunnel','bridge'])],['==',['coalesce',['get','tunnel'],'no'],'no'],
    ['==',['coalesce',['get','bridge'],'no'],'no'],['!',['has','railway']]]
  for(const edge of [true,false]){
    const id=prefix+(edge?'-edge':'-core')
    if(map.getLayer(id))continue
    const width=(w:number):Expr=>['case',foot,w*.65+(edge?1.7:0),w+(edge?1.8:0)]
    map.addLayer({id,type:'line',source,...(extra?{}:{'source-layer':'transportation'}),filter,minzoom:15.3,
      layout:{'line-join':'round','line-cap':'round'},
      paint:{'line-width':['interpolate',['exponential',1.8],['zoom'],15,1,16,width(2),18,width(7),20,width(18)],
        'line-color':edge?'#117797':['case',restricted,'#7399b5',foot,'#deff96','#acfaff'],
        'line-opacity':['interpolate',['linear'],['zoom'],15.3,0,16.3,.96]}},before)
  }
  // Crossbars distinguish mapped steps from a flat path. Restricted ways
  // keep their separate dashed marking. The bars are not a stair count.
  const steps=prefix+'-steps'
  if(!map.getLayer(steps))map.addLayer({id:steps,type:'line',source,...(extra?{}:{'source-layer':'transportation'}),
    filter:['all',filter,['!',restricted],['any',fields('class',['steps']),fields('subclass',['steps']),fields('highway',['steps'])]],
    minzoom:17,paint:{'line-width':['interpolate',['linear'],['zoom'],17,2,18,4,20,10],
      'line-color':'#107890','line-dasharray':[.27,.85],'line-opacity':.88}},before)
  const driveway=prefix+'-restricted'
  if(!map.getLayer(driveway))map.addLayer({id:driveway,type:'line',source,...(extra?{}:{'source-layer':'transportation'}),
    filter:['all',filter,restricted],minzoom:17,
    paint:{'line-width':['interpolate',['linear'],['zoom'],17,1,20,2],
      'line-color':'#deebf7','line-opacity':.88,'line-dasharray':[2,2]}},before)
}

export function paintDetails(map:GLMap,features:Feature[]){
  if(!features.length)current.delete(map)
  else current.set(map,features)
  const data={type:'FeatureCollection' as const,features}
  const source=map.getSource<GeoJSONSource>(DETAIL_SOURCE)
  if(source){source.setData(data);return}
  if(!features.length||!map.getLayer('runnit-skyline'))return
  const road=map.getStyle().layers.find(l=>l.type==='line'&&l['source-layer']==='transportation')?.id
  map.addSource(DETAIL_SOURCE,{type:'geojson',data,maxzoom:18,tolerance:0,
    attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'})
  map.addLayer({id:'runnit-osm-garden',type:'fill',source:DETAIL_SOURCE,minzoom:15,
    filter:['all',['==',['geometry-type'],'Polygon'],['any',['==',['get','leisure'],'garden'],
      ['==',['get','landuse'],'allotments'],['==',['get','natural'],'scrub']]],
    paint:{'fill-color':['case',['==',['get','natural'],'scrub'],'#078565','#55bd66'],
      'fill-outline-color':'#82eed2','fill-opacity':.75}},road??'runnit-skyline')
  // Use only surveyed points. Keep the 2D canopy below streets and
  // building outlines and hide it when the skyline draws the 3D plant.
  const shrub:Expr=['==',['get','natural'],'shrub']
  map.addLayer({id:PLAN_TREES,type:'circle',source:DETAIL_SOURCE,minzoom:16,
    layout:{visibility:map.getPitch()>0?'none':'visible'},
    filter:['all',['==',['geometry-type'],'Point'],['in',['get','natural'],['literal',['tree','shrub']]]],
    paint:{'circle-radius':['interpolate',['exponential',1.6],['zoom'],16,['case',shrub,1,1.8],
        18,['case',shrub,2.1,4.6],20,['case',shrub,4,9]],
      'circle-color':['case',shrub,'#83de36','#009768'],'circle-stroke-width':.85,
      'circle-stroke-color':'#caff88','circle-opacity':.96}},road??'runnit-skyline')
  installLanes(map,DETAIL_SOURCE,'runnit-skyline',true)
  map.addLayer({id:'runnit-osm-fence',type:'line',source:DETAIL_SOURCE,minzoom:15.5,
    filter:['all',['==',['geometry-type'],'LineString'],['has','barrier']],
    paint:{'line-color':['case',['==',['get','barrier'],'hedge'],'#007552','#518aa5'],'line-width':1.5}},'runnit-skyline')
  map.addLayer({id:'runnit-osm-plan',type:'fill',source:DETAIL_SOURCE,minzoom:15,
    filter:['all',['==',['geometry-type'],'Polygon'],['has','building']],
    paint:{'fill-color':'#92dced','fill-outline-color':'#1897cb','fill-opacity':.38}},'runnit-skyline')
  lightMapDetails(map,mapNight(map))
}
