import { test } from 'node:test'
import assert from 'node:assert/strict'
import { styleDaylight, syncBuildings } from '../src/lib/mapDaylight.ts'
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
  for (const material of ['glass','concrete','water','stone','grass','pearl','zinc','clay']) {
    const id = registerFinish(map, material)
    assert.equal(registerFinish(map,material),id)
    const image = atlas.get(id)
    assert.deepEqual(mapFinish(material),image)
    assert.equal(image.data.length,4*image.width*image.height)
    assert.ok(image.data.every((v,i) => i%4!==3 || v===255))
    bytes += image.data.byteLength
  }
  assert.equal(atlas.size,8)
  assert.ok(bytes <= 56*1024)
})
