export type LandmarkKind='stadium'|'track'|'sports_hall'|'pitch'|'soccer'|'tennis'|'pool'|'church'|'chapel'|'townhall'|
  'school'|'university'|'monument'|'museum'|'hospital'|'station'|'worship'|'castle'|'forest'|
  'house'|'apartments'|'terrace'|'residential'|'garage';

const tag=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():'';

// Only inspect names after the source identifies a compatible facility.
// In particular, a street, shop or housing estate can be named after one.
function named(p:Record<string,unknown>,word:RegExp){
  return ['name','name:de','name_de','name:en','name_en'].some(key=>word.test(tag(p[key])));
}

function worship(p:Record<string,unknown>,sub:string):LandmarkKind {
  const religion=tag(p.religion)||sub;
  if(religion==='chapel')return 'chapel';
  if(religion==='church'||religion==='cathedral')return 'church';
  if(religion && religion!=='christian' && religion!=='place_of_worship')return 'worship';
  if(named(p,/(?:^|[\s(-])(?:\p{L}*kapelle|chapel|chapelle)(?=$|[\s),.-])/u))return 'chapel';
  if(religion==='christian'||named(p,/(?:^|[\s(-])(?:\p{L}*kirche|church|cathedral|kathedrale|église)(?=$|[\s),.-])/u))
    return 'church';
  return 'worship';
}

function sport(p:Record<string,unknown>,kind:string):LandmarkKind|undefined {
  switch(kind){
    case 'pitch':{
      const code=tag(p.sport)||tag(p.subclass);
      return code==='soccer'||code==='tennis'?code:'pitch';
    }
    case 'stadium': case 'track': case 'sports_hall': return kind;
    case 'swimming_pool':return 'pool';
    case 'sports_centre':
      if(named(p,/(?:^|[\s(-])(?:\p{L}*(?:sporthalle|turnhalle)|sports hall)(?=$|[\s),.-])/u))return 'sports_hall';
  }
}

function building(kind:string):LandmarkKind|undefined {
  switch(kind){
    case 'house': case 'detached':return 'house';
    case 'apartments':return 'apartments';
    case 'garage': case 'garages': case 'carport':return 'garage';
    case 'terrace': case 'semidetached_house':return 'terrace';
    case 'residential':return 'residential';
    case 'train_station':return 'station';
    case 'cathedral':return 'church';
    case 'mosque': case 'synagogue': case 'temple': case 'religious':return 'worship';
    case 'church': case 'chapel': case 'townhall': case 'school': case 'university': case 'hospital':
    case 'museum': case 'castle': case 'monument': case 'sports_hall': case 'stadium':return kind;
  }
}

// Source layer names, not Liberty style IDs. See openmaptiles/openmaptiles
// layers/{landuse,landcover,building,water,transportation} and layers/poi/poi.sql.
export function landmarkKind(p:Record<string,unknown>,layer:string):LandmarkKind|undefined {
  const kind=tag(p.class),sub=tag(p.subclass);
  if(layer==='water')return kind==='swimming_pool'?'pool':undefined;
  if(layer==='landcover'){
    if((kind==='wood'||kind==='forest') && (!sub||sub==='wood'||sub==='forest'))return 'forest';
    return;
  }
  // A track in transportation is a way, not an athletics facility.
  if(layer!=='poi' && layer!=='landuse' && layer!=='building')return;
  if(layer==='landuse'){
    if(kind==='forest'||(!kind&&tag(p.landuse)==='forest'))return 'forest';
    if(kind==='residential'||(!kind&&tag(p.landuse)==='residential'))return 'residential';
    if(kind==='school'||kind==='university'||kind==='hospital')return kind;
    if(kind)return sport(p,kind);
  }
  // Standard building tiles carry height, colour and hide_3d only. Some
  // sources retain explicit OSM building types. Never infer one from size.
  if(layer==='building'){
    const type=building(tag(p.building)) ??
      (kind==='building'||kind==='residential'?building(sub):undefined) ?? building(kind);
    if(type)return type;
  }
  const amenity=tag(p.amenity),historic=tag(p.historic);
  if(amenity==='townhall'||amenity==='school'||amenity==='university'||amenity==='hospital')return amenity;
  if(amenity==='swimming_pool')return 'pool';
  if(historic==='monument'||historic==='castle')return historic;
  if(tag(p.tourism)==='museum')return 'museum';
  if(tag(p.railway)==='station' && tag(p.station)!=='subway')return 'station';
  if(amenity==='place_of_worship'||kind==='place_of_worship')return worship(p,sub);
  if(tag(p.leisure))return sport(p,tag(p.leisure));
  if(layer!=='poi')return;

  // POI classes are groups, not always literal types. The subclass of
  // pitch, unlike stadium, is the sport itself. Religion works similarly.
  if(kind==='railway')return sub==='station'?'station':undefined;
  if(kind==='town_hall')return sub==='townhall'?'townhall':undefined;
  if(kind==='college')return sub==='university'?'university':undefined;
  if(kind==='pitch')return sport(p,kind);
  if(kind==='sports_centre'&&sub==='sports_hall')return 'sports_hall';
  if(sub && sub!==kind)return;
  switch(kind){
    case 'school': case 'university': case 'hospital': case 'museum': case 'monument':
    case 'castle': case 'townhall': case 'church': case 'chapel':return kind;
    default:return sport(p,kind);
  }
}
