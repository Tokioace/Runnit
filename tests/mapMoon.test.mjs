import test from 'node:test'
import assert from 'node:assert/strict'
import {mapMoon} from '../src/lib/mapMoon.ts'

const hour=3600000
const at=(time,lat=0,lng=0)=>mapMoon(lat,lng,Date.parse(time))

test('known new moon and full moon dates, including the April 2024 total solar eclipse',()=>{
  assert.ok(at('2024-04-08T18:21Z').illumination<.0002)
  const dallas=at('2024-04-08T18:42Z',32.78,-96.8)
  assert.ok(dallas.altitude>64&&dallas.altitude<66)
  assert.ok(dallas.illumination<.0002)
  assert.ok(at('2024-03-25T07:00Z').illumination>.999)
  assert.ok(at('2024-12-15T09:02Z').illumination>.995)
  const before=at('2024-04-06T05:00Z'),after=at('2024-04-10T19:00Z')
  assert.equal(before.waxing,false)
  assert.equal(after.waxing,true)
  // Both thin crescents are above the equatorial horizon. The sun is
  // below it and the lit limb must point down in CSS coordinates.
  for(const moon of [before,after]){
    assert.ok(moon.altitude>0&&moon.illumination<.10)
    assert.ok(moon.angle>45&&moon.angle<135)
  }
})

test('quarters on either hemisphere share phase but have different bright limb orientation',()=>{
  for(const [date,waxing] of [['2024-04-15T19:13Z',true],['2024-04-02T03:15Z',false]]){
    const north=at(date,50),south=at(date,-50)
    assert.ok(north.altitude>0&&south.altitude>0)
    assert.equal(north.waxing,waxing)
    assert.equal(south.waxing,waxing)
    assert.ok(Math.abs(north.illumination-.5)<.004)
    assert.equal(north.illumination,south.illumination)
    assert.equal(Math.abs(north.angle)<90,waxing)
    assert.equal(Math.abs(south.angle)<90,!waxing)
  }
})

test('the geometric horizon includes lunar parallax at rising and setting',()=>{
  // Meeus example 47.a, 1992 April 12 0h TT. RA about 134.69°, range
  // 368410 km. At the geocentric horizon an observer sees the centre
  // nearly a degree lower. The map uses UTC, so allow a minute of offset.
  const epoch=Date.UTC(1992,3,12)-60000
  for(const [longitude,sign] of [[-155.5,1],[24.5,-1]]){
    const altitude=mapMoon(0,longitude,epoch).altitude
    assert.ok(Math.abs(altitude+Math.atan(6371/368410)*180/Math.PI)<.10)
    assert.ok(mapMoon(0,longitude,epoch+sign*hour/6).altitude>0)
    assert.ok(mapMoon(0,longitude,epoch-sign*hour/6).altitude<0)
  }
  assert.ok(at('2024-03-25T06:00Z').altitude>0)
  assert.ok(at('2024-03-25T07:00Z').altitude<0)
  assert.ok(at('2024-03-25T18:00Z').altitude<0)
  assert.ok(at('2024-03-25T19:00Z').altitude>0)
})

test('at high latitudes some days have neither a moonrise nor a moonset',()=>{
  for(const latitude of [80,90])for(let i=0;i<24;i++){
    const summer=Date.UTC(2024,5,22,i),winter=Date.UTC(2024,11,15,i)
    for(const sign of [-1,1]){
      const south=mapMoon(sign*latitude,0,summer),north=mapMoon(sign*latitude,0,winter)
      assert.ok(south.altitude*sign<0 && north.altitude*sign>0)
      assert.ok(Number.isFinite(south.angle)&&Number.isFinite(north.angle))
    }
  }
})

test('repeated worlds identify the same sky and invalid coordinates never display a moon',()=>{
  const now=Date.UTC(2026,1,1)
  for(const lng of [-540,-180,180,540]){
    const moon=mapMoon(52,lng,now),original=mapMoon(52,180,now)
    for(const key of ['altitude','illumination','angle'])assert.ok(Math.abs(moon[key]-original[key])<1e-8)
    assert.equal(moon.waxing,original.waxing)
  }
  for(const args of [[91,0,now],[NaN,0,now],[0,Infinity,now],[0,0,NaN],[0,0,1e16]])
    assert.deepEqual(mapMoon(...args),{altitude:-90,illumination:0,waxing:false,angle:0})
})
