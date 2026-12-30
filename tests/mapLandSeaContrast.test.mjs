import test from 'node:test';
import {styleDaylight} from '../src/lib/mapDaylight.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../src/lib/mapDaylight.ts', import.meta.url), 'utf8',
);

const luminance = hex => {
  const s = hex.replace('#', '');
  const channels = [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
  const linear = channels.map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
};

test('the street label and its ice-blue outline have at least 7:1 contrast at a fixed size',()=>{
  const css=readFileSync(new URL('../src/components/map/mapRunner.css',import.meta.url),'utf8')
  const labels=css.match(/\.runnit-street-names span\s*\{([^}]*)\}/)[1]
  const ink=labels.match(/color:(#[a-f0-9]{6})/i)[1]
  const halo=labels.match(/text-stroke:[\d.]+px (#[a-f0-9]{6})/i)[1]
  assert.ok((luminance(halo)+.05)/(luminance(ink)+.05)>=7)
  assert.match(labels,/font:700 11\.5px/)
})

const palette=street=>{
  const layers=[{type:'background',id:'land'},{type:'fill',id:'water',maxzoom:14}]
  const colors={}
  styleDaylight({
    getStyle:()=>({layers}),getSource:()=>({}),getLayer:id=>id==='runnit-3d-buildings'||id==='runnit-skyline',
    setLight(){},setSky(){},setPaintProperty(id,key,expression){
      if(!['background-color','fill-color'].includes(key))return
      colors[id]=new Map()
      for(let i=3;i<expression.length;i+=2)colors[id].set(expression[i],expression[i+1])
    },
  },street)
  return colors
}

test('world and Europe land are distinctly lighter than sea on the exact openmaptiles layers', () => {
  const {land,water}=palette(false)
  const landWorld = luminance(land.get(2));
  const seaWorld = luminance(water.get(2));
  const landEurope = luminance(land.get(4));
  const seaEurope = luminance(water.get(4));
  assert.ok(landWorld > seaWorld * 3, 'world land needs materially brighter luminance');
  assert.ok(landEurope > seaEurope * 3, 'European coastlines need clear land/sea separation');
});

test('coastline uses the actual Liberty water fill outline, not a fictitious line layer', () => {
  const start = source.indexOf("layer.type === 'fill' && name === 'water'");
  const end = source.indexOf("layer.type === 'fill' && /water/.test(name)", start);
  assert.ok(start >= 0 && end > start);
  const coastal = source.slice(start, end);
  assert.match(coastal, /setPaintProperty\(layer\.id, 'fill-outline-color'/);
  assert.match(coastal, /3, 'rgba\(112,226,250,0\.72\)'/);
  assert.match(coastal, /5, 'rgba\(113,232,254,0\.78\)'/);
  assert.match(coastal, /11, 'rgba\(80,205,238,0\.08\)'/);
  assert.match(coastal, /13, 'rgba\(80,205,238,0\)'/);
  assert.doesNotMatch(coastal, /addLayer\(\{/);
  assert.ok(source.indexOf("layer.type === 'fill' && name === 'water'") <
            source.indexOf("layer.type === 'fill' && /water/.test(name)"));
});

test('distant relief and landuse overlays stop drowning out Greece and islands', () => {
  assert.match(source, /0, 0\.035, 3, 0\.03, 6, 0\.01, 7, 0/);
  assert.match(source, /3, 0\.012, 7, 0\.04, 10, 0\.15, 15, 0\.56/);
  assert.match(source, /2, ice \? 0\.08 : 0\.018, 7, 0\.045, 10, 0\.15/);
  assert.match(source, /3, 0\.012, 7, 0\.045, 10, 0\.14, 14, 0\.56/);
});

test('near-city colors and existing true race signals use daylight colors at street zoom', () => {
  assert.match(source, /13, '#d4f1ed'/);
  assert.match(source, /13, '#21b8f5'/);
  const renderer = readFileSync(new URL('../src/components/map/ArcadeMapLibreView.tsx', import.meta.url), 'utf8');
  assert.match(renderer, /function syncDistantDots\(/);
  assert.match(renderer, /installCommunityLayers\(map\)/);
  assert.match(source, /map\.setPaintProperty\(layer\.id, 'line-opacity',/);
});

test('Street keeps distinct daylight land and water at every overview stop without changing the city palette',()=>{
  const base=palette(false),street=palette(true)
  for(const zoom of [0,2,4,7]){
    const land=luminance(street.land.get(zoom)),sea=luminance(street.water.get(zoom))
    assert.ok(land>.3&&sea>.05)
    assert.ok((land+.05)/(sea+.05)>=3,'Low coast contrast at zoom '+zoom)
  }
  for(const zoom of [10,13])for(const kind of ['land','water'])
    assert.equal(street[kind].get(zoom),base[kind].get(zoom))
})
