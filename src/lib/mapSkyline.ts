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
  const variation=((hash>>>12)&255)/255;
  const factor=design < .26 ? 1.48 : design < .53 ? 1.31 : design < .75 ? .74 : 1;
  const height=Math.min(90, factor*(9+radius*1.9+(11+radius*2.15)*variation));
  return {x:(worldX-Math.round(worldX))/unit,y:(center.y-origin.y)/unit,radius,height,design};
}

// The same draw call lofts four independent silhouettes. Each cross-section
// is [radius, elevation]. Keep every vertex inside the inscribed circle.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 site;
layout(location=1) in float design;
uniform mat4 matrix;
uniform float growth;
out vec3 local;
out vec3 detail;
const vec2 deco[${levels}]=vec2[](
  vec2(.99,0.), vec2(.99,.16), vec2(.88,.16), vec2(.88,.49),
  vec2(.87,.51),vec2(.73,.51), vec2(.73,.67), vec2(.59,.68),
  vec2(.59,.78),vec2(.39,.8),  vec2(.39,.85), vec2(.27,.875),
  vec2(.23,.91),vec2(.06,.91), vec2(.05,.98), vec2(0.,1.05));
const vec2 sail[${levels}]=vec2[](
  vec2(.92,0.), vec2(.97,.15), vec2(.98,.24), vec2(.96,.30),
  vec2(.93,.38),vec2(.87,.47), vec2(.78,.56), vec2(.66,.65),
  vec2(.54,.72),vec2(.42,.79), vec2(.30,.85), vec2(.22,.9),
  vec2(.16,.93),vec2(.11,.96), vec2(.06,.99), vec2(0.,1.04));
const vec2 terraces[${levels}]=vec2[](
  vec2(.99,0.), vec2(.99,.30), vec2(.99,.33), vec2(.86,.33),
  vec2(.84,.58),vec2(.87,.61), vec2(.68,.61), vec2(.66,.81),
  vec2(.70,.84),vec2(.54,.84), vec2(.53,.96), vec2(.56,1.),
  vec2(.36,1.), vec2(.25,1.04),vec2(.17,1.06),vec2(0.,1.06));
const vec2 pearl[${levels}]=vec2[](
  vec2(.9,0.),  vec2(.94,.18), vec2(.73,.26), vec2(.67,.5),
  vec2(.74,.72),vec2(.95,.75), vec2(.96,.77), vec2(.86,.77),
  vec2(.86,.9), vec2(.9,.91),  vec2(.90,.94), vec2(.61,.95),
  vec2(.56,.98),vec2(.44,1.),  vec2(.29,1.02),vec2(0.,1.03));
void main(){
  int i=gl_VertexID/(${2*(facets+1)});
  int ring=i+gl_VertexID%2;
  float turn=float((gl_VertexID/2)%${facets+1})/${facets}.;
  float angle=6.2831853*turn;
  vec2 direction=vec2(cos(angle),sin(angle));
  vec2 section=design<.26 ? deco[ring] : design<.53 ? sail[ring] :
    design<.75 ? terraces[ring] : pearl[ring];
  float h=section.y;
  vec2 offset=direction*section.x;
  if(design<.26||design>=.53&&design<.75){
    // Chamfered corners, set back step by step above the streets.
    vec2 block=clamp(direction*1.6,-1.,1.);
    offset=section.x*mix(direction,block*.70,.87);
    if(design>=.53)offset+=vec2(.42,-.22)*(1.-section.x);
  }else if(design<.53){
    // Curved profile sweeps towards a narrow, off-centre apex.
    float signX=design<.395?1.:-1.;
    offset.y*=.67;
    offset.x+=signX*.93*(1.-section.x);
  }else{
    h+=.14*offset.x*smoothstep(.22,.86,h);
  }
  float rise=site.w*h*growth;
  gl_Position=matrix*vec4(site.xy+site.z*offset, rise,1.);
  local=vec3(direction,rise);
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
  vec3 shell=mix(vec3(.39,.65,.82),vec3(1.,1.,.98),sqrt(sun));
  shell+=glint*.35+rim*.09;
  float floorY=fract(local.z*.285);
  float reflection=.20*smoothstep(.25,.55,floorY)+.09*sin(.24*local.z+n.x);
  vec3 glass=mix(vec3(.012,.18,.46),vec3(.11,.85,1.),sun*.68+reflection);
  glass+=vec3(.23,.31,.32)*rim+vec3(.63,.62,.56)*glint;
  float mullion=step(.93,fract(detail.x*24.));
  float floorLine=step(.88,floorY);
  glass=mix(glass,shell,.41*max(mullion,floorLine));
  vec3 lit=shell;
  if(variant<.26){
    // Chrome ribs rise continuously through the set-backs to the mast.
    if(i==2.||i==5.||i==7.||i==9.){
      float ribs=step(.50,fract(detail.x*12.+.25));
      lit=mix(glass,shell,ribs);
    }else if(i==4.||i==6.||i==8.)lit=vec3(.78,.96,1.);
    else if(i==12.)lit=vec3(.14,.81,.97);
  }else if(variant<.53){
    // Two white flying buttresses envelope a single deep-blue sail.
    float wing=abs(n.x-.17*sin(local.z*.09));
    if(i<11.&&wing<.76)lit=glass;
    if(i<9.&&abs(n.x)<.069)lit=mix(shell,vec3(.2,.94,1.),.52);
  }else if(variant<.75){
    // Layered garden terraces with a small skylight on the upper deck.
    if(i==0.||i==3.||i==6.||i==9.)lit=mix(glass,shell,step(.81,fract(4.*detail.x)));
    else if(i==2.||i==5.||i==8.)lit=mix(vec3(.16,.55,.24),vec3(.76,.97,.31),sun);
    else if(i>=12.)lit=vec3(.05,.66,.92)+.24*glint;
  }else{
    // Helical fins and an observation deck under the slanted glass lens.
    if(i==2.||i==3.||i==7.||i>=11.){
      float fin=step(.84,fract(detail.x*4.+.022*local.z));
      lit=i>=11.?mix(vec3(.025,.43,.75),vec3(.76,1.,1.),(14.-i)*.32):
        mix(glass,shell,fin);
    }else if(i==6.)lit=vec3(.65,.98,.18);
    else if(i==4.)lit*=vec3(.52,.73,.92);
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
