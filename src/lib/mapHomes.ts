import {buildings,mixParcel,type Parcel} from './mapArchitecture.ts'
import type {Site} from './mapLandmarkFootprints.ts'

// Homes share the city's glass, curved walls, crown meshes and night shader.
// Only the skyline is stylised. Keep the actual walls, neighbours and yards.
const villas=['BIOSPHERE','MARINA','GARDEN','ATRIUM','ORBIT','LAGOON','ARCADE','SAIL']
const flats=['GARDEN','TWIN','CRYSTAL','ATRIUM','ARCADE','ORBIT','MARINA','TERRACES']
const rows=['MARINA','ATRIUM','GARDEN','LAGOON','TERRACES']
export function homeModel(site:Site,kind:'house'|'apartments'|'residential'|'terrace'){
  const {seed,width,depth,sourceHeight}=site
  const block=kind==='apartments'||kind==='residential'&&((sourceHeight??0)>11||width*depth>340||site.rings.length>1)
  const residence:Parcel['residence']=kind==='terrace'?3:block?2:1
  const choices=residence===3?rows:block?flats:villas
  const family=choices[mixParcel(seed^0x8687)%choices.length]
  const index=buildings.findIndex(([name])=>name===family)
  const design=(index+.05+.90*site.design)/buildings.length
  // Exaggerate small homes less than high-rise blocks, but allow enough
  // height for a glass pavilion above the last occupied floor.
  const scale=Math.min(1,Math.sqrt(width*depth)/14)
  const variation=mixParcel(seed^0x361c)/4294967296
  const display=block?29+variation*19:residence===3?17+variation*6:12+variation*12
  const height=Math.min(70,Math.max(sourceHeight??0,display*scale))
  return {...site,residence,design,height}
}
