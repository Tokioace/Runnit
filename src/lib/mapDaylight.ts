import type { ExpressionSpecification, Map as GLMap } from 'maplibre-gl';
import { skylineLayer, SKYLINE_ID } from './mapSkyline.ts';
import { installStreetNames, isStreetName } from './mapStreetNames.ts';
import { registerFinish } from './mapSurfaces.ts';
import { installGreenAreas } from './mapVegetation.ts';
import { installLanes, PLAN_TREES } from './mapDetailLayers.ts';
import { installTwilight, streetSky } from './mapTwilight.ts';
export { isStreetName } from './mapStreetNames.ts';

export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const BUILDING_TILES = 'https://tiles.openfreemap.org/planet';
const BUILDING_LAYER_ID = 'runnit-3d-buildings';
const SHADOW_ID = 'runnit-building-shadow';
const SITES = 'runnit-tower-sites';
const COUNTRY_GLOW_LAYER_ID = 'runnit-country-boundary-glow';
export const PITCH_DEGREES = 46;
export const BEARING_DEGREES = -13;

export function syncBuildings(map: GLMap) {
  if(map.getLayer(PLAN_TREES))map.setLayoutProperty(PLAN_TREES,'visibility',map.getPitch()>0?'none':'visible');
  if (map.getLayer(SITES)) {
    // Keep the vector polygons queryable in 3D, without painting rectangles
    // under the skyline. A flat plan is useful again in the 2D view.
    map.setPaintProperty(SITES, 'fill-opacity', map.getPitch() > 0 ? 0 : .76);
    return;
  }
  for (const id of [SHADOW_ID, BUILDING_LAYER_ID]) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', map.getPitch() > 0 ? 'visible' : 'none');
  }
}

/** Preserve Liberty’s roads, paths, boundaries and labels. Fade into daylight at city zoom. */
export function styleDaylight(map: GLMap, street = import.meta.env?.MODE === 'street') {
  if (street && map.getLayer(SKYLINE_ID)?.type==='custom') return;
  if (street) streetSky(map,0);
  // Garden courtyards and glass use the same local light.
  map.setLight(street
    ? { anchor: 'viewport', color: '#fffef9', intensity: 0.56, position: [1.45, 235, 47] }
    : { anchor: 'viewport', color: '#fffdf3', intensity: 0.72, position: [1.4, 215, 42] });
  const layers = map.getStyle().layers ?? [];
  for (const [index, layer] of layers.entries()) {
    const name = layer.id.toLowerCase();
    if (name.startsWith('runnit-')) continue;
    if (street && (layer.type === 'fill' || layer.type === 'fill-extrusion' || layer.type === 'line') &&
        (layer['source-layer'] === 'building' || /building/.test(name))) {
      // Liberty can supply separate roof, outline and wall layers. None
      // belong in the 3D city, even while the GPU or a tile is warming up.
      map.setLayoutProperty(layer.id,'visibility','none');
      continue;
    }
    try {
      // Keep geometry, source filters and label order. Only add detail at
      // street scale, where it will not obscure the land/sea hierarchy.
      if (street && layer.type === 'fill' && !map.getLayer('runnit-detail-' + name)) {
        const finish = name === 'landuse_residential' ? 'meadow' : name === 'water'
          ? 'water' : name === 'park' ? 'grass' : null;
        if (finish && (layer.maxzoom ?? 24) > 14) {
          map.addLayer({
            ...layer, id: 'runnit-detail-' + name, minzoom: Math.max(14, layer.minzoom ?? 0),
            paint: {
              'fill-pattern': registerFinish(map, finish),
              'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 16, 0.96],
            },
          }, layers[index+1]?.id);
          if (finish === 'water') {
            // Trace the same shoreline twice for the shallow turquoise edge
            // and its bright strand. Neither changes the water polygon.
            for (const [id, width, color, blur] of [
              ['lagoon',14,'#41fbf4',5], ['shore',2.4,'#eaffff',.4],
            ] as const) {
              map.addLayer({
                id:'runnit-'+id,type:'line',source:layer.source,'source-layer':layer['source-layer'],
                filter:layer.filter,minzoom:14,layout:{'line-join':'round'},
                paint:{'line-width':['interpolate',['linear'],['zoom'],14,0,17,width],
                  'line-color':color,'line-opacity':.88,'line-blur':blur},
              },layers[index+1]?.id);
            }
          }
        }
      }
      if (layer.type === 'raster' && name === 'natural_earth') {
        // Default hillshading gives low-zoom land large grey patches. Preserve
        // subtle relief while giving the network map its deep blue contrast.
        map.setPaintProperty(layer.id, 'raster-opacity',
          ['interpolate', ['linear'], ['zoom'], 0, 0.035, 3, 0.03, 6, 0.01, 7, 0]);
      } else if (layer.type === 'line' && name === 'boundary_2') {
        // The OpenFreeMap Liberty country-border layer (admin_level=2).
        map.setPaintProperty(layer.id, 'line-color', '#27e9ff');
        map.setPaintProperty(layer.id, 'line-width',
          ['interpolate', ['linear'], ['zoom'], 0, 0.65, 2, 0.9, 4, 1.25, 7, 1.65, 10, 1.15, 14, 0.7]);
        map.setPaintProperty(layer.id, 'line-opacity',
          ['interpolate', ['linear'], ['zoom'], 0, 0.34, 2, 0.48, 4, 0.66, 7, 0.88, 10, 0.70, 14, 0.33]);
      } else if (layer.type === 'line' && name === 'boundary_3') {
        // Internal states are much quieter so countries remain the hierarchy.
        map.setPaintProperty(layer.id, 'line-color', '#3d8caa');
        map.setPaintProperty(layer.id, 'line-opacity',
          ['interpolate', ['linear'], ['zoom'], 4, 0.13, 9, 0.25, 13, 0.13]);
        map.setPaintProperty(layer.id, 'line-width', 0.85);
      } else if (layer.type === 'line' && name === 'boundary_disputed') {
        // Preserve the style's dashed disputed-boundary semantics.
        map.setPaintProperty(layer.id, 'line-color', '#3aa9c2');
        map.setPaintProperty(layer.id, 'line-opacity', 0.55);
      } else if (layer.type === 'line' && name === 'park_outline') {
        // The bright mint/green perimeter seen around woodland park polygons
        // is not a country border. Lower its intensity rather than highlighting it.
        map.setPaintProperty(layer.id, 'line-color', '#438c6d');
        map.setPaintProperty(layer.id, 'line-opacity',
          ['interpolate', ['linear'], ['zoom'], 3, 0, 8, 0.02, 11, 0.10, 15, 0.29]);
        map.setPaintProperty(layer.id, 'line-width', 0.75);
      } else if (layer.type === 'fill' && name === 'park') {
        map.setPaintProperty(layer.id, 'fill-color', '#53d86b');
        map.setPaintProperty(layer.id, 'fill-outline-color', '#559e7b');
        map.setPaintProperty(layer.id, 'fill-opacity',
          ['interpolate', ['linear'], ['zoom'], 3, 0.012, 7, 0.04, 10, 0.15, 15, 0.56]);
      } else if (layer.type === 'fill' && name.startsWith('landcover_')) {
        const ice = name.includes('ice');
        const sand = name.includes('sand');
        const wetland = name.includes('wetland');
        // Unify forest/grass/sand/wetland/ice silhouettes at far zoom.
        // At street zoom retain subtle landscape differentiation.
        if (wetland) map.setPaintProperty(layer.id, 'fill-pattern', null);
        map.setPaintProperty(layer.id, 'fill-color',
          ['interpolate', ['linear'], ['zoom'],
            2, ice ? '#254252' : '#0b2439',
            9, ice ? '#354f62' : '#133449',
            14, ice ? '#f5ffff' : sand ? '#ffecb3' : wetland ? '#66dcc4' : /wood|forest/.test(name) ? '#4ebd81' : '#89e748']);
        map.setPaintProperty(layer.id, 'fill-opacity',
          ['interpolate', ['linear'], ['zoom'], 2, ice ? 0.08 : 0.018, 7, 0.045, 10, 0.15, 14, 0.53]);
      } else if (layer.type === 'fill' && name.startsWith('landuse_')) {
        // Residential/industrial and amenities used to remain pale grey;
        // quiet them down without hiding streets or actual buildings.
        const residential = name === 'landuse_residential';
        map.setPaintProperty(layer.id, 'fill-color', ['interpolate', ['linear'], ['zoom'],
            2, '#0c273d', 9, residential ? '#143348' : '#17394b',
            14, residential ? (street ? '#87de84' : '#bde3ed')
              : /pitch|recreation|park/.test(name) ? '#87d976' : street ? '#85e3cc' : '#cedee9']);
        map.setPaintProperty(layer.id, 'fill-opacity',
          ['interpolate', ['linear'], ['zoom'], 3, 0.012, 7, 0.045, 10, 0.14, 14, 0.56]);
      } else if (layer.type === 'background') {
        // At continental scale the real coastline is the primary reference.
        // Transition back to the same roads and roofs at city zoom.
        map.setPaintProperty(layer.id, 'background-color',
          ['interpolate', ['linear'], ['zoom'],
            0, street ? '#58cdbd' : '#1c3e53', 2, street ? '#56cbb8' : '#1b3b51',
            4, street ? '#47c2b9' : '#1b3c50', 7, street ? '#42ada6' : '#18394e',
            10, '#6dabad', 13, '#d4f1ed', 15, street ? '#7ddd84' : '#d4f1ed']);
      } else if (layer.type === 'fill' && /building/.test(name)) {
        map.setPaintProperty(layer.id, 'fill-color', '#74aed0');
        map.setPaintProperty(layer.id, 'fill-opacity', 0.94);
      } else if (layer.type === 'line' && /road|street|highway|transportation/.test(name)) {
        const main = /motorway|trunk|primary|main/.test(name);
        const casing = name.includes('cas');
        const path = /path|pedestrian|footway|cycle/.test(name);
        if (street && !casing && !path && /motorway|trunk|primary|main|minor|tertiary|secondary|residential/.test(name) &&
            !/tunnel|rail|bridge|link|dash|outline|service|construction/.test(name) &&
            (layer.maxzoom ?? 24) > 14 && !map.getLayer('runnit-inlay-'+name)) {
          // A narrow aqua inlay runs inside the existing boulevard. Retain
          // source, filter, layer order, bridges and all street names.
          const edge=layer.paint?.['line-width'];
          const minzoom=Math.max(layer.minzoom??0,14);
          if(edge) {
            for(const [role, shade, width] of [
              ['edge','#006fc1',main?3.7:1.75],['trim','#97fbff',main?2.45:.9],
            ] as const) {
              map.addLayer({...layer,id:'runnit-'+role+'-'+name,minzoom,
                paint:{'line-gap-width':edge,'line-color':shade,
                  'line-width':['interpolate',['linear'],['zoom'],14,0,16.75,width,19,width*1.6]}},layer.id);
            }
          }
          map.addLayer({...layer,id:'runnit-inlay-'+name,minzoom,
            paint:{'line-width':['interpolate',['linear'],['zoom'],14,0,16,main?5.5:2,19,main?10:4],
              'line-color':main?'#2cb6ff':'#8de6ff','line-opacity':1}},layers[index+1]?.id);
          if(main)map.addLayer({...layer,id:'runnit-dash-'+name,minzoom,
            paint:{'line-width':['interpolate',['linear'],['zoom'],14,0,17,1.3,19,2],
              'line-color':'#faffff','line-dasharray':[5,4]}},layers[index+1]?.id);
        }
        const minor = street
          ? (casing ? '#108aba' : path ? '#feffaf' : '#f9ffff')
          : (casing ? '#6aaec6' : path ? '#43899c' : '#ffffff');
        map.setPaintProperty(layer.id, 'line-color', main
          ? ['interpolate', ['linear'], ['zoom'], 3, '#355676', 8, '#567f9f', 12, '#85b8d5', 16, street ? (casing ? '#0572c5' : '#ffffff') : (casing ? '#7cb2cd' : '#fffbe3')]
          : ['interpolate', ['linear'], ['zoom'], 3, '#29435e', 8, '#416b86', 12, '#608caa', 16, minor]);
        map.setPaintProperty(layer.id, 'line-opacity',
          main ? ['interpolate', ['linear'], ['zoom'], 3, 0.20, 6, 0.38, 9, 0.68, 12, 0.94, 16, 1]
            : ['interpolate', ['linear'], ['zoom'], 3, 0.06, 6, 0.12, 9, 0.35, 12, 0.82, 16, 0.96]);
      } else if (layer.type === 'fill' && name === 'water') {
        // The Liberty/OpenMapTiles water POLYGON covers seas, lakes and coastlines.
        // Use its polygon edge, rather than inventing a water LineString layer.
        // On world/Europe zoom, water must be substantially darker than land.
        map.setPaintProperty(layer.id, 'fill-color',
          ['interpolate', ['linear'], ['zoom'],
            0, street ? '#064774' : '#05101f', 2, street ? '#074e81' : '#061425',
            4, street ? '#064c82' : '#071728', 7, street ? '#094775' : '#0a2033',
            10, '#096faf', 13, '#21b8f5']);
        map.setPaintProperty(layer.id, 'fill-outline-color',
          ['interpolate', ['linear'], ['zoom'],
            0, 'rgba(104,213,245,0.56)',
            3, 'rgba(112,226,250,0.72)',
            5, 'rgba(113,232,254,0.78)',
            8, 'rgba(80,205,238,0.42)',
            11, 'rgba(80,205,238,0.08)',
            13, 'rgba(80,205,238,0)']);
      } else if (layer.type === 'fill' && /water/.test(name)) {
        map.setPaintProperty(layer.id, 'fill-color',
          ['interpolate', ['linear'], ['zoom'], 2, '#061425', 8, '#0a2033', 13, '#21b8f5']);
      } else if (layer.type === 'fill' && /park|wood|forest|landcover|grass/.test(name)) {
        map.setPaintProperty(layer.id, 'fill-color',
          ['interpolate', ['linear'], ['zoom'], 2, '#102b39', 8, '#113743', 13, '#74d776']);
      } else if (layer.type === 'line' && /waterway/.test(name)) {
        map.setPaintProperty(layer.id, 'line-color', '#21b8f5');
      } else if (street && layer.type === 'symbol' && layer['source-layer'] === 'transportation_name') {
        // Street labels are placed together after the building layer.
        continue;
      } else if (layer.type === 'symbol' && /label|place|road|transportation|water/.test(name)) {
        map.setPaintProperty(layer.id, 'text-color', ['interpolate', ['linear'], ['zoom'], 9, '#bed6e9', 12, '#173e62']);
        map.setPaintProperty(layer.id, 'text-halo-color', ['interpolate', ['linear'], ['zoom'], 9, '#081a30', 12, '#f8ffff']);
        map.setPaintProperty(layer.id, 'text-halo-width', 1.4);
      }
    } catch {
      // Optional style layers can have data-driven paint; never break base-map load.
    }
  }
  // Backlit cyan national borders reuse OpenFreeMap's actual boundary data,
  // never hand-drawn approximations or fictional geometry. The verified
  // Liberty style provides openmaptiles/boundary and boundary_2.
  if (map.getSource('openmaptiles') && map.getLayer('boundary_2') &&
      !map.getLayer(COUNTRY_GLOW_LAYER_ID)) {
    map.addLayer({
      id: COUNTRY_GLOW_LAYER_ID,
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['all',
        ['==', ['get', 'admin_level'], 2],
        ['!=', ['get', 'maritime'], 1],
        ['!=', ['get', 'disputed'], 1],
        ['!', ['has', 'claimed_by']],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#17d5ff',
        'line-width': ['interpolate', ['linear'], ['zoom'],
          1, 1.5, 3, 2.5, 5, 4, 8, 4.2, 12, 2],
        'line-opacity': ['interpolate', ['linear'], ['zoom'],
          1, 0.055, 3, 0.095, 5, 0.17, 8, 0.20, 12, 0.035],
        'line-blur': 2.4,
      },
    }, 'boundary_2');
  }
  // Share the base style's vector source. Loading the same tiles twice is
  // particularly expensive during GPS recentering on a mobile connection.
  const source = map.getSource('openmaptiles') ? 'openmaptiles' : 'runnit-buildings-source';
  if (!map.getSource(source)) {
    map.addSource(source, { type: 'vector', url: BUILDING_TILES });
  }
  if (street) {
    if (map.getLayer(SKYLINE_ID)) return;
    const before = layers.find(layer => layer.type === 'symbol')?.id;
    const road=layers.find(l=>l.type==='line'&&l['source-layer']==='transportation');
    installGreenAreas(map,source,road?.id??before);
    if(road)installLanes(map,source,before);
    if (!map.getLayer(SITES)) map.addLayer({
      id:SITES, type:'fill',source,'source-layer':'building',minzoom:14,
      paint:{'fill-color':'#dbfaff','fill-outline-color':'#188bd3',
        'fill-opacity':map.getPitch()>0 ? 0 : .76, 'fill-opacity-transition':{duration:0,delay:0}},
    },before);
    map.addLayer(skylineLayer(map,SITES,source),before);
    installStreetNames(map,layers.filter(isStreetName));
    installTwilight(map,SKYLINE_ID);
    return;
  }
  if (!map.getLayer(BUILDING_LAYER_ID)) {
    const layers = map.getStyle().layers;
    // Some releases of Liberty ship their own extrusion layer.
    for (const layer of layers) {
      if (layer.type === 'fill-extrusion' && layer['source-layer'] === 'building')
        map.setLayoutProperty(layer.id, 'visibility', 'none');
    }
    const firstLabelId = layers.find(layer => layer.type === 'symbol')?.id;
    // A soft offset ground shadow uses the same footprints as the roofs.
    const visibility = map.getPitch() > 0 ? 'visible' : 'none';
    map.addLayer({
      id: SHADOW_ID, type: 'fill', source, 'source-layer': 'building', minzoom: 14,
      layout: { visibility },
      paint: {
        'fill-color': '#003665', 'fill-opacity': 0.24,
        'fill-translate-anchor': 'viewport',
        'fill-translate': ['interpolate', ['linear'], ['zoom'],
          14, ['literal', [0, 0]], 16, ['literal', [3, 4]], 19, ['literal', [9, 12]]],
      },
    }, firstLabelId);
    const height:ExpressionSpecification=['to-number', ['coalesce', ['get', 'render_height'], ['get', 'height'], 10], 10];
    map.addLayer({
      id: BUILDING_LAYER_ID,
      type: 'fill-extrusion',
      source,
      'source-layer': 'building',
      minzoom: 14,
      layout: { visibility },
      paint: {
        'fill-extrusion-color': [
          'interpolate', ['linear'], height,
          0, '#369add', 25, '#7dc9f7', 90, '#c7edff',
        ],
        // Liberty uses a schematic default height for unmeasured buildings.
        // Keep this visual fallback separate from terrain and route metrics.
        'fill-extrusion-height': [
          'interpolate', ['linear'], ['zoom'], 14, 0, 15.5, height,
        ],
        'fill-extrusion-base': ['to-number', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.95,
      },
    }, firstLabelId);
  }
}
