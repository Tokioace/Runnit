import { MercatorCoordinate, type Map as GLMap, type CustomLayerInterface, type MapSourceDataEvent } from 'maplibre-gl';

export const SKYLINE_ID = 'runnit-skyline';
const maxTowers = 180;
const facets = 24;
const levels = 16;

// Inscribe a circular tower inside the footprint. A bounding box alone could
// put the tower in a courtyard, across a street or in the gap of a U block.
// Work in a local metric frame so the GPU never adds metres to world floats.
export function towerSite(rings: number[][][], origin: MercatorCoordinate) {
  const polygon = rings[0];
  if (!polygon || polygon.length < 4 || polygon.length > 256 || rings.length > 12) return;
  const unit = origin.meterInMercatorCoordinateUnits();
  let west=Infinity, north=Infinity, east=-Infinity, south=-Infinity;
  for (const [lng,lat] of polygon) {
    west=Math.min(west,lng); east=Math.max(east,lng);
    north=Math.min(north,lat); south=Math.max(south,lat);
  }
  const lon=(west+east)/2, lat=(north+south)/2;
  if (!Number.isFinite(lon+lat) || Math.abs(lat)>85 || Math.abs(lon)>180 || east-west>.01) return;
  const center=MercatorCoordinate.fromLngLat([lon,lat]);
  const xScale=1/(360*unit), yScale=xScale/Math.cos(lat*Math.PI/180);
  let radius=20;
  for(const ring of rings) {
    if(ring.length<4 || ring.length>256) return;
    let inside=false;
    for(let i=0, j=ring.length-1;i<ring.length;j=i++) {
      const ax=(ring[i][0]-lon)*xScale, ay=(ring[i][1]-lat)*yScale;
      const bx=(ring[j][0]-lon)*xScale, by=(ring[j][1]-lat)*yScale;
      const dx=bx-ax, dy=by-ay;
      if ((ay>0)!==(by>0) && ax-ay*dx/dy>0) inside=!inside;
      const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy || 1)));
      radius=Math.min(radius,Math.hypot(ax+t*dx,ay+t*dy));
      if (radius<3.2) return;
    }
    if (inside!==(ring===polygon)) return;
  }
  if(!Number.isFinite(radius))return;
  const worldX=center.x-origin.x;
  // Stable variation also for tiles without feature IDs and villages with
  // a single default building height. Architecture is purely illustrative.
  const hash=Math.imul(Math.round(lon*1e6),73856093)^Math.imul(Math.round(lat*1e6),19349663);
  const design=(hash>>>0)/4294967296;
  const height=Math.min(88, 8+radius*1.65+(13+radius*3)*design*design);
  return {x:(worldX-Math.round(worldX))/unit,y:(center.y-origin.y)/unit,radius,height,design};
}

// One instanced draw. A lathed glass shaft, two cantilevered garden decks,
// a slanted crown and a stepped skylight. Each pair is [radius, elevation].
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 site;
layout(location=1) in float design;
uniform mat4 matrix;
uniform float growth;
out vec3 local;
out vec3 detail;
const vec2 profile[${levels}]=vec2[](
  vec2(.93,0.),vec2(.93,.12),vec2(.8,.17),vec2(.76,.42),
  vec2(.98,.44),vec2(.98,.47),vec2(.75,.47),vec2(.69,.77),
  vec2(.90,.79),vec2(.90,.82),vec2(.66,.82),vec2(.62,.965),
  vec2(.64,1.),vec2(.49,1.),vec2(.43,1.025),vec2(0.,1.025));
void main(){
  int i=gl_VertexID/(${2*(facets+1)});
  float turn=float((gl_VertexID/2)%${facets+1})/${facets}.;
  float angle=6.2831853*turn;
  vec2 direction=vec2(cos(angle),sin(angle));
  vec2 section=profile[i+gl_VertexID%2];
  float h=section.y;
  // Three silhouettes: a flared pearl, a swept fin and a narrowing sail.
  float curve=design<.36 ? .10*sin(h*5.) : design<.71 ? .12*h : -.085*h;
  float tilt=design<.36 ? .02 : design<.71 ? .075 : .13;
  vec2 offset=direction*min(1.,section.x*(1.+curve));
  float rise=site.w*(h+tilt*offset.x*smoothstep(.35,1.,h))*growth;
  gl_Position=matrix*vec4(site.xy+site.z*offset, rise,1.);
  local=vec3(offset,rise);
  detail=vec3(turn,float(i),design);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 local;
in vec3 detail;
out vec4 color;
void main(){
  float i=floor(detail.y+.5), variant=detail.z;
  vec2 n=normalize(local.xy+vec2(.0001));
  float sun=clamp(dot(n,vec2(-.76,.65))*.5+.5,0.,1.);
  float glint=pow(max(0.,dot(n,vec2(-.48,.878))),28.);
  float rim=pow(abs(n.x),6.);
  float radial=length(local.xy);
  vec3 shell=mix(vec3(.39,.66,.85),vec3(1.,1.,.98),sqrt(sun));
  vec3 lit=shell+glint*.35+rim*.09;
  if(i==2. || i==6. || i==10. || i==13. || i==14.){
    float cell=fract(detail.x*24.);
    float floorY=fract(local.z*.31);
    float sheen=smoothstep(.26,.65,floorY)*.18;
    vec3 glass=mix(vec3(.012,.22,.52),vec3(.09,.85,1.),sun*.68+sheen);
    glass+=vec3(.25,.33,.31)*rim+vec3(.55,.53,.42)*glint;
    // Fins and continuous sky reflections behind the horizontal spandrels.
    float bands=step(.87,floorY)+step(.925,cell);
    float fin=step(.895,fract(detail.x*4.+.016*local.z*(variant-.36)));
    lit=mix(glass,shell,min(1.,bands*.51+fin));
    if(i==14.)lit=mix(vec3(.025,.43,.75),vec3(.76,1.,1.),radial*1.95);
  }else if(i==5. || i==9.){
    lit=mix(vec3(.19,.62,.22),vec3(.84,1.,.12),radial*sun+.21);
  }else if(i==12.){
    lit=vec3(.99,1.,1.);
  }else if(i==3. || i==7.){
    lit*=vec3(.52,.73,.92);
  }
  color=vec4(lit,1.);
}`;

function towerDevice(gl:WebGL2RenderingContext) {
  const program=gl.createProgram(), buffer=gl.createBuffer(), vao=gl.createVertexArray();
  const dispose=()=>{gl.deleteBuffer(buffer);gl.deleteVertexArray(vao);gl.deleteProgram(program);};
  if(!program||!buffer||!vao){dispose();return;}
  for (const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader=gl.createShader(type);
    if(!shader){dispose();return;}
    gl.shaderSource(shader,code);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){dispose();return;}
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(let i=0;i<2;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,i===0?4:1,gl.FLOAT,false,20,i*16);
    gl.vertexAttribDivisor(i,1);
  }
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER,null);
  const matrix=gl.getUniformLocation(program,'matrix'),growth=gl.getUniformLocation(program,'growth');
  return {dispose,draw(data:Float32Array,changed:boolean,transform:Float32Array,scale:number){
    if(changed){
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER,null);
    }
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniformMatrix4fv(matrix,false,transform);
    gl.uniform1f(growth,scale);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*(facets+1)*(levels-1),data.length/5);
    gl.bindVertexArray(null);
  }};
}

export function skylineLayer(map:GLMap, footprintLayer:string): CustomLayerInterface {
  let origin:MercatorCoordinate;
  let data=new Float32Array(0);
  let device:ReturnType<typeof towerDevice>;
  let dirty=true, changed=false, failed=false, mounted=false;
  let owner:ReturnType<GLMap['getLayer']>;
  const transform=new Float32Array(16);
  const invalidate=()=>{dirty=true;};
  const source=(event:MapSourceDataEvent)=>{if(event.sourceId==='openmaptiles')invalidate();};
  const reset=()=>{device=undefined;changed=true;dirty=true;failed=false;};
  const refresh=()=>{
    if(!mounted||!dirty||failed||map.getZoom()<15||map.getPitch()<1||!map.getLayer(footprintLayer))return;
    dirty=false;
    const center=MercatorCoordinate.fromLngLat(map.getCenter());
    const sites=new Map<string,NonNullable<ReturnType<typeof towerSite>>>();
    const hits=map.queryRenderedFeatures({layers:[footprintLayer]});
    for(const hit of hits.slice(0,1600)){
      const shape=hit.geometry;
      const polygons=shape.type==='Polygon'?[shape.coordinates]:shape.type==='MultiPolygon'?shape.coordinates:[];
      for(const polygon of polygons){
        const site=towerSite(polygon,center);
        if(site)sites.set(Math.round(site.x)+','+Math.round(site.y),site);
      }
    }
    // A dense downtown must not multiply GPU cost without limit.
    const nearest=Array.from(sites.values()).sort((a,b)=>
      (a.x*a.x+a.y*a.y)-(b.x*b.x+b.y*b.y)).slice(0,maxTowers);
    origin=center;
    data=new Float32Array(nearest.flatMap(t=>[t.x,t.y,t.radius,t.height,t.design]));
    changed=true;
    map.triggerRepaint();
  };
  // A full style replacement (retry or offline fallback) may drop the old
  // style without invoking onRemove. Retire only that exact layer instance.
  function retire(){
    if(!mounted)return;
    mounted=false;
    map.off('idle',refresh);
    map.off('moveend',invalidate);
    map.off('sourcedata',source);
    map.off('webglcontextrestored',reset);
    map.off('style.load',checkOwner);
    map.off('remove',retire);
    device?.dispose();
    reset();
  }
  function checkOwner(){
    if(map.getLayer(SKYLINE_ID)!==owner)retire();
  }
  return {
    id:SKYLINE_ID,type:'custom',renderingMode:'3d',
    onAdd(){
      owner=map.getLayer(SKYLINE_ID);
      mounted=true;
      map.on('style.load',checkOwner);
      map.on('remove',retire);
      map.on('idle',refresh);
      map.on('moveend',invalidate);
      map.on('sourcedata',source);
      map.on('webglcontextrestored',reset);
    },
    onRemove:retire,
    render(gl,{defaultProjectionData}){
      if(!mounted||failed||!data.length||map.getPitch()<=0||map.getZoom()<15)return;
      device??=towerDevice(gl);
      if(!device){failed=true;return;}
      const m=defaultProjectionData.mainMatrix, unit=origin.meterInMercatorCoordinateUnits();
      for(let j=0;j<12;j++)transform[j]=m[j]*unit;
      for(let j=0;j<4;j++)transform[j+12]=m[j]*origin.x+m[j+4]*origin.y+m[j+12];
      // Collapse into the podium at close inspection, keeping the lane legible.
      const growth=Math.min(1,map.getZoom()-15,map.getPitch()/35,2**(17.25-map.getZoom()));
      device.draw(data,changed,transform,growth);
      changed=false;
    },
  };
}
