// node scripts/qa-city-variety.mjs
// A synthetic, CPU-only census of nominal shapes. It does not measure
// distinguishability on screen or the number of hand-authored models.
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {cityLot,stride} from '../src/lib/mapBlocks.ts'
import {massing,buildCrown} from '../src/lib/mapArchitecture.ts'

const side=2000
const origin=MercatorCoordinate.fromLngLat([0,0])
const unit=origin.meterInMercatorCoordinateUnits()
// Reuse longitude and latitude boundaries. Each parcel is 20 x 20 in the
// renderer's local metre coordinates, on a 24 m grid with no real map data.
const edges=Array.from({length:side},(_,i)=>{
  const start=(i-side/2)*24
  const corner=m=>new MercatorCoordinate(origin.x+m*unit,origin.y+m*unit).toLngLat()
  return [corner(start),corner(start+20)]
})
const keys=new Float64Array(side*side)
const profiles=new Uint8Array(2**23/8)
let profileCount=0,withCrown=0

// Exact mixed-radix encoding, 10+10+3+7+7+10 = 47 bits. No geographic
// position, seed, rotation, colour, family index or second part contributes.
function dm(metres,limit){
  const n=Math.round(metres*10)
  if(!(n>=0 && n<limit))throw Error('Dimension outside packing range: '+metres)
  return n
}
function dimensions(height,deck,parts){
  let key=dm(height,1024)*1024+dm(height*deck,1024)
  const present=parts.length>0
  const shape=present?parts[6]+1:0
  if(!Number.isInteger(shape) || shape<0 || shape>6)throw Error('Invalid shape code')
  key=key*8+shape
  key=key*128+(present?dm(parts[8],128):0)
  key=key*128+(present?dm(parts[9],128):0)
  return key*1024+(present?dm((parts[11]-parts[10])*height,1024):0)
}

const parts=[]
for(let y=0;y<side;y++){
  const [{lat:n},{lat:s}]=edges[y]
  for(let x=0;x<side;x++){
    const [{lng:w},{lng:e}]=edges[x]
    const lot=cityLot([[[w,n],[e,n],[e,s],[w,s],[w,n]]],origin)
    if(!lot?.convex || Math.abs(lot.width-20)>.0001 || Math.abs(lot.depth-20)>.0001)
      throw Error('Invalid synthetic lot at '+x+', '+y)
    const plan=massing(lot.seed,lot.design)
    parts.length=0
    // Convex lots use the ring directly. Triangle indices are only needed
    // for the interior seat of a concave building or a courtyard.
    buildCrown(lot,[],[],parts,plan)
    if(parts.length%stride)throw Error('Truncated roof instance')
    if(parts.length)withCrown++
    keys[y*side+x]=dimensions(lot.height,plan.deck,parts)

    // Separate measurement of the first packed shader attribute. Its
    // count is never added to or multiplied by the dimension count.
    const id=plan.traits[0]
    if(!Number.isInteger(id) || id<0 || id>=2**23)throw Error('Invalid profile')
    const byte=id>>>3,mask=1<<(id&7)
    if(!(profiles[byte]&mask)){
      profiles[byte]|=mask
      profileCount++
    }
  }
}
keys.sort()
let distinct=1
for(let i=1;i<keys.length;i++)if(keys[i]!==keys[i-1])distinct++
console.log(JSON.stringify({parcels:keys.length,withCrown,distinctDimensionsDm:distinct,
  distinctShaderProfiles23Bit:profileCount},null,2))
assert.ok(distinct>=2_000_000,'Fewer than two million distinct nominal geometries at 10 cm precision')
