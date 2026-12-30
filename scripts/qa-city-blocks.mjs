// Fictional OpenMapTiles features. All distances are east / north in metres
// from the ordinary runner fixture. No rendering logic or model IDs here.
export function cityBlocks(center) {
  const layers={}
  const east=111195*Math.cos(center.latitude*Math.PI/180)
  const xy=([x,y])=>[center.longitude+x/east,center.latitude+y/111195]
  let id=0
  function add(layer,properties,type,coordinates){
    ;(layers[layer]??=[]).push({type:'Feature',id:++id,properties,geometry:{type,coordinates}})
  }
  function area(layer,properties,points){
    add(layer,properties,'Polygon',[[...points,points[0]].map(xy)])
  }
  function site(layer,properties,x,y,w,d,angle=0){
    const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
    area(layer,properties,[[-w,-d],[w,-d],[w,d],[-w,d]].map(([u,v])=>[x+(u*c-v*s)/2,y+(v*c+u*s)/2]))
  }
  const land=(kind,...args)=>site('landuse',{class:kind},...args)
  const wood=(...args)=>site('landcover',{class:'wood',subclass:'forest'},...args)
  const park=(...args)=>site('park',{},...args)
  const building=(x,y,w,d,h,angle=0)=>site('building',{render_height:h,render_min_height:0},x,y,w,d,angle)
  const poi=(kind,subclass,name,x,y)=>add('poi',{class:kind,subclass,name},'Point',xy([x,y]))
  const tree=(x,y,diameter,leaf_type='broadleaved')=>add('poi',{
    class:'natural',subclass:'tree',diameter_crown:diameter,leaf_type},'Point',xy([x,y]))
  function road(kind,name,...path){
    const points=path.map(xy)
    add('transportation',{class:kind},'LineString',points)
    add('transportation_name',{class:kind,name},'LineString',points)
  }

  // Old town. The residential lawns end before the high street and the
  // office district. Church and town hall have ordinary untyped footprints.
  road('primary','Marktstraße',[0,-810],[0,830])
  road('minor','Kirchgasse',[-83,34],[181,34])
  road('primary','Brückenstraße',[-730,-26],[181,-26])
  road('minor','Lindenweg',[-83,114],[181,114])
  road('minor','Ringallee',[80,-710],[80,702])
  road('minor','Poststraße',[-83,-112],[181,-112])
  road('minor','Panoramaweg',[-83,250],[181,250])
  building(-43,6,47,24,42,-5)
  poi('place_of_worship','christian','Sternkirche',-43,6)
  building(42,10,50,24,28)
  poi('town_hall','townhall','Rathaus am Markt',42,10)
  park(-42,6,66,42)
  park(41,-12,59,12)
  // Individual survey points in this fictional fixture. The app must
  // not create a ring around the church or a row along the river.
  tree(-69,18,6)
  tree(-70,-9,7,'needleleaved')
  tree(-58,-10,5)
  tree(-23,-10,6)
  tree(21,-12,6)
  tree(54,-13,7)
  tree(64,-12,5,'needleleaved')
  land('garden',-42,-144,59,28)
  tree(-60,-143,7)
  tree(-37,-141,8)
  tree(-23,-148,5)
  function homes(x,y,cols,rows){
    land('residential',x,y,cols*22,rows*29)
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      const n=(j*3+i*5+Math.abs(x))%7
      building(x+22*(i-(cols-1)/2),y+29*(j-(rows-1)/2),13+n%4,10+n%3,6+n%5,(n-3)*2)
    }
  }
  for(const x of [-43,41]){
    homes(x,73,3,2)
    homes(x,-74,3,2)
    homes(x,-190,3,3)
  }
  homes(121,1,3,1)
  homes(121,-73,3,2)
  // Separate commercial lots produce the ordinary towers behind the roofs.
  for(const x of [-58,-24,24,58,107,139]){
    for(const y of [145,188,226])building(x,y,25,29,30+Math.abs(x+y)%30)
  }
  for(const x of [105,137])for(const y of [57,91])building(x,y,24,24,34+(x+y)%18)
  wood(-44,359,73,128)
  wood(42,387,62,171)
  park(118,363,54,132)

  // A tree-lined river along the west bank and a second residential quarter.
  const river=offset=>Array.from({length:117},(_,i)=>{
    const y=i*14-810
    return [-128+11*Math.sin(y/83)+offset,y]
  })
  area('water',{class:'river'},[...river(-15),...river(15).reverse()])
  road('path','Uferweg',...river(22))
  road('path','Auenpfad',...river(-22))
  road('minor','Waldstraße',[-238,-710],[-238,730])
  road('minor','Am Forst',[-570,172],[-165,172])
  wood(-196,83,52,146)
  wood(-196,330,52,92)
  wood(-436,388,269,192)
  tree(-173,58,8)
  tree(-192,94,6,'needleleaved')
  tree(-207,107,9)
  tree(-201,141,7,'needleleaved')
  tree(-218,-90,8,'needleleaved')
  tree(-217,-133,7)
  tree(-174,-153,6)
  tree(-158,-148,7,'needleleaved')
  for(const x of [-302,-407,-512]){
    homes(x,65,4,5)
    homes(x,-84,4,2)
    homes(x,-260,4,8)
  }
  for(const x of [-355,-460])road('minor','Buchenweg',[x,-399],[x,172])
  // Rows and flats on a residential street in the west. Supply explicit
  // tags where available and exercise zoning for the untyped smaller lots.
  road('minor','Birkenweg',[-562,-41],[-238,-41])
  land('residential',-352,-6,190,39)
  site('building',{building:'terrace',render_height:9},-310,-8,64,16)
  site('building',{building:'apartments',render_height:18},-400,-8,68,22)
  for(const x of [-302,-407,-512]){
    road('minor','Amselweg',[x-48,23],[x+48,23])
    road('minor','Finkenweg',[x-48,109],[x+48,109])
  }
  road('minor','Bahnhofstraße',[-560,280],[-235,280])
  road('minor','Museumsgasse',[-445,172],[-445,280])
  building(-373,227,94,46,22)
  poi('railway','station','Bahnhof',-373,227)
  building(-268,216,51,49,21)
  poi('museum','museum','Museum',-268,216)
  building(-508,226,79,63,29)
  poi('hospital','hospital','Klinik',-508,226)
  park(-190,-116,74,90)
  building(-186,-116,54,49,30,7)
  poi('castle','castle','Burg',-186,-116)

  // At z16 the tile east of the centre spans roughly x=165..568 and
  // y=-132..270. Keep sports sites clear of its edges and clipping buffers.
  road('primary','Stadionallee',[181,-690],[181,740])
  road('minor','Parkring',[556,-670],[556,740])
  road('minor','Am Stadion',[181,125],[556,125])
  road('minor','Südkurve',[181,-93],[556,-93])
  land('stadium',360,15,193,133,-6)
  park(220,16,50,173)
  park(512,16,52,173)
  road('path','Zielweg',[181,15],[246,15])
  road('path','Arenaplatz',[475,15],[556,15])
  homes(235,202,4,3)
  homes(502,202,4,3)
  wood(365,205,136,86)

  // School sports campus one tile north. The school is matched by land
  // use, the hall and the memorial by separate POIs and real footprints.
  road('minor','Campusallee',[181,286],[556,286])
  road('minor','Schulweg',[181,450],[207,450],[207,487],[425,487],[425,450],[556,450])
  road('minor','Sportplatzweg',[425,286],[425,631])
  road('minor','Höhenweg',[181,575],[556,575])
  land('track',322,414,168,95,5)
  building(487,396,76,45,14)
  poi('sports_centre','sports_hall','Sporthalle',487,396)
  land('school',490,509,104,97)
  building(493,503,83,42,16)
  park(485,318,100,44)
  building(467,316,16,15,22)
  poi('monument','monument','Laufdenkmal',467,316)
  wood(311,531,145,63)
  park(301,317,195,40)
  wood(364,632,306,65)
  // Southern sports park, with separate playing field and outdoor pool.
  road('minor','Bäderweg',[181,-360],[556,-360])
  road('minor','Am Sportpark',[380,-93],[380,-360])
  land('pitch',289,-239,116,76,-9)
  poi('pitch','soccer','Sportplatz',289,-239)
  site('water',{class:'swimming_pool'},461,-240,58,31)
  park(455,-305,121,55)
  homes(282,-458,7,4)
  wood(474,-444,123,128)
  return layers
}

// Simulated survey, returned through the intercepted Overpass POST only.
// Fixed field observations sit between the plots of our fictional village.
export function yardSurvey(longitude=10.237){
  const elements=[]
  const ll=([x,y])=>({lon:longitude+x/(111195*Math.cos(48.761*Math.PI/180)),lat:48.761+y/111195})
  const tree=(x,y,n)=>elements.push({type:'node',id:elements.length+1,...ll([x,y]),
    tags:{natural:'tree',leaf_type:n?'needleleaved':'broadleaved',diameter_crown:n?'4':'6'}})
  const way=(tags,...points)=>elements.push({type:'way',id:elements.length+1,tags,geometry:points.map(ll)})
  const box=(tags,x,y,w,d)=>way(tags,[x,y],[x+w,y],[x+w,y+d],[x,y+d],[x,y])
  way({highway:'service',service:'alley'},[-302,23],[-302,109])
  way({highway:'footway'},[-351,50],[-333,50],[-312,49],[-269,50],[-252,50])
  way({highway:'footway'},[-324,23],[-324,109])
  way({highway:'service',service:'alley'},[-355,79],[-253,79])
  for(const [x,y] of [[-342,44],[-320,44],[-297,44],[-341,72],[-322,72],[-276,72],[-298,87],[-277,87]]){
    box({leisure:'garden'},x,y,13,4)
    way({barrier:'hedge'},[x,y],[x+13,y],[x+13,y+4])
    tree(x+3,y+1)
    tree(x+10,y+2,1)
    elements.push({type:'node',id:elements.length+1,...ll([x+6,y+2]),tags:{natural:'shrub',diameter_crown:'2.2'}})
  }
  for(const [x,y] of [[-342,53],[-320,53],[-297,53],[-275,53],[-340,82],[-319,82],[-296,72]]){
    box({building:'garage'},x,y,6,4)
    way({highway:'service',service:'driveway',access:'private'},[x+3,y+2],[x+3,y>70?79:50])
    way({barrier:'fence'},[x+7,y-1],[x+14,y-1],[x+14,y+5])
    tree(x+11,y+2)
  }
  way({barrier:'wall'},[-325,53],[-325,75])
  way({barrier:'fence'},[-281,52],[-281,75])
  way({barrier:'hedge'},[-346,25],[-346,48])
  way({barrier:'fence'},[-303.7,51],[-303.7,78])
  return {elements}
}
