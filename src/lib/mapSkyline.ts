import { MercatorCoordinate, type Map as GLMap, type CustomLayerInterface, type MapSourceDataEvent } from 'maplibre-gl';
import { cityLot, gardenEdge, blockInstances, stride } from './mapBlocks.ts';

export const SKYLINE_ID='runnit-skyline';
const maxLots=480;
const levels=16;

// A map with a visible GPS runner has one protected contact point. Read the
// current canvas size, including compact viewports, rather than enlarging or
// relocating the runner when a wall crosses its line of sight.
const runners=new WeakMap<GLMap,{point:[number,number];node:HTMLCanvasElement}>();
export function attachSkylineRunner(map:GLMap,point:[number,number],node:HTMLCanvasElement){
  const entry={point,node};
  runners.set(map,entry);
  map.triggerRepaint();
  return ()=>{
    if(runners.get(map)===entry){
      runners.delete(map);
      map.triggerRepaint();
    }
  };
}

export function skylineView(map:GLMap){
  const canvas=map.getCanvas();
  const width=canvas.clientWidth, height=canvas.clientHeight;
  const entry=runners.get(map);
  const position=entry && map.project(entry.point);
  const scale=entry?.node.clientWidth || Math.max(75,Math.min(142,height*.17));
  if(!position || !Number.isFinite(position.x+position.y))
    return {width,height,scale,x:-1e5,y:-1e5};
  return {width,height,scale,x:position.x-width*.5,y:height*.5-position.y};
}


// The first pair of every wall is the original edge. For convex parcels
// upper floors may recede towards an interior point. Concave parcels and
// inner rings remain vertical, so a curve never bridges a road or courtyard.
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec4 site;
layout(location=1) in vec4 extent;
layout(location=2) in vec4 edge;
layout(location=3) in vec4 extra;
uniform mat4 matrix;
uniform float growth;
uniform vec4 view;
uniform float athlete;
vec2 screenAt(vec4 base){
  return .5*view.xy*base.xy/max(.01,base.w);
}
// Perspective-correct upper bound for the projected rise above the same
// ground vertex. Holding the bound in CSS pixels makes it independent of DPR,
// zoom, latitude and tilt. The same calculation closes walls and roof seams.
float riseLimit(vec4 foot,float pixels){
  float w=max(.01,foot.w);
  float limit=2.*pixels/max(view.y,1.);
  float vertical=abs(matrix[2].y-matrix[2].w*foot.y/w);
  return limit*w/max(.00001,vertical+limit*abs(matrix[2].w));
}
uniform highp int pass;
out vec3 local;
out vec3 world;
out vec2 uv;
flat out float design;
flat out float facade;
void main(){
  if(pass==3){
    float angle=6.2831853*float((gl_VertexID/2)%10)/9.;
    float level=float(gl_VertexID/20+gl_VertexID%2)/5.;
    vec2 dir=vec2(cos(angle),sin(angle));
    float cone=site.w>.67?1.-level*.61:1.;
    vec2 pos=site.xy+dir*site.z*cone*sin(level*3.14159265);
    vec4 root=matrix*vec4(pos,0.,1.);
    float gap=length((screenAt(root)-view.zw)/athlete);
    float h=min(site.z*(2.+site.w*1.44)*growth,riseLimit(root,athlete*.28));
    gl_Position=matrix*vec4(pos,.1+level*h*smoothstep(.22,.48,gap),1.);
    local=vec3(dir,level);
    design=site.w;
    return;
  }
  bool roof=pass==1;
  bool shadow=pass==2;
  float t=roof?1.:float(gl_VertexID/2)/${levels-1}.;
  float right=float(gl_VertexID%2);
  vec2 ground=roof && gl_VertexID==2 ? extra.xy:mix(edge.xy,edge.zw,right);
  design=site.w;
  vec2 n=(ground-site.xy)/extent.xy;
  float curve=0., lean=0., slope=0.;
  // The continuous envelope runs all the way from pavement to roof.
  if(design<.20){
    curve=.18*t+.55*pow(t,3.);
    lean=.72; slope=.36;
  }else if(design<.41){
    curve=.10*t+.29*pow(t,6.);
    slope=.09;
  }else if(design<.60){
    curve=.25*smoothstep(.33,.4,t)+.24*smoothstep(.6,.67,t)+.22*smoothstep(.86,.93,t);
    lean=-.38;
  }else if(design<.81){
    curve=.16*sin(t*3.14159)+.12*t*t;
    slope=-.30;
  }else{
    curve=.43*sin(t*3.12)+.06*t;
    slope=.09;
  }
  float roundness=smoothstep(.0,.32,t)*(.42+.48*design);
  vec2 pos=ground-site.xy;
  // Rounding is clipped to the original ray from the interior point.
  float bulge=max(0.,1.-.49/max(.0001,length(n)));
  pos*=1.-roundness*bulge*extent.z;
  // The accent lean comes from the lot's own geometry. Interpolate
  // towards its centroid, never translate into the next house.
  pos*=1.-curve*extent.z*clamp(1.-lean*n.x,.55,1.35);
  vec4 base=matrix*vec4(site.xy,0.,1.);
  vec4 foot=matrix*vec4(site.xy+pos,0.,1.);
  vec2 delta=(screenAt(base)-view.zw)/athlete;
  // Lower whole lots towards the feet and in the foreground. Preserve the
  // footprint. A narrow street must never move or widen under a GPS fix.
  float lane=length(vec2(delta.x,delta.y*1.23));
  float room=mix(.10,1.,smoothstep(.20,.68,lane));
  float foreground=mix(.42,1.,smoothstep(-.81,.22,base.y/max(.01,base.w)));
  float height=site.z*growth*foreground*room;
  float cap=riseLimit(base,athlete*.46);
  height=height*cap/sqrt(height*height+cap*cap);
  float rise=t*min(height*(1.+slope*n.x),riseLimit(foot,athlete*.48));
  world=vec3(site.xy+pos,rise);
  if(shadow)world=vec3(ground+vec2(.23,.18)*height,.07);
  gl_Position=matrix*vec4(world,1.);
  local=vec3(n,t);
  uv=vec2(extra.x+right*extra.y,mix(extra.z,extra.w,right));
  facade=extent.z;
}`;

const fragment=`#version 300 es
precision highp float;
in vec3 local;
in vec3 world;
in vec2 uv;
flat in float design;
flat in float facade;
uniform highp int pass;
uniform vec3 contact;
out vec4 color;

// A soft cutaway keeps the ankle and its GPS ring legible even when the
// measured position is inside a large polygon. It affects scenery only.
vec4 scene(vec3 paint){
  vec2 p=(gl_FragCoord.xy-contact.xy)/contact.z;
  // The cutaway follows the silhouette, not the camera centre. Keep the
  // foremost facade softly visible beyond the ring, even on a 4 m lane.
  float y=p.y-clamp(p.y,0.,.15);
  float clearance=length(vec2(p.x,y*1.60));
  float a=.08+.92*smoothstep(.278,.455,clearance);
  return vec4(mix(vec3(.33,.86,.98),paint,a)*a,a);
}
float seam(float x,float width){
  float spread=max(.001,fwidth(x));
  float gap=abs(fract(x)-.5);
  return (1.-smoothstep(max(.0,width-spread*.45),width+spread*.55,gap))*
    (1.-smoothstep(.42,.95,spread));
}
void main(){
  if(pass==3){
    float light=clamp(.17+local.z*.82+dot(local.xy,vec2(-.34,.10)),0.,1.);
    vec3 leaves=mix(vec3(.015,.31,.23),vec3(.31,.77,.024),light);
    leaves=mix(leaves,vec3(.87,1.,.13),pow(light,4.)*(.46+.47*design));
    color=scene(leaves);
    return;
  }
  if(pass==2){color=scene(vec3(.03,.25,.52))*.26;return;}
  vec3 white=vec3(.97,1.,1.);
  float t=local.z;
  float k=fract(design*17.);
  vec3 deep=k<.25?vec3(.018,.15,.55):k<.60?vec3(.014,.23,.47):
    k<.86?vec3(.085,.15,.52):vec3(.03,.33,.41);
  vec3 sky=k<.25?vec3(.15,.83,1.):k<.60?vec3(.04,.93,.95):
    k<.86?vec3(.26,.65,1.):vec3(.035,.91,.74);
  vec3 accent=k<.4?vec3(.76,.99,.13):k<.83?vec3(.12,.98,1.):vec3(1.,.80,.12);
  float d=length(local.xy);
  if(pass==1){
    // Roof gardens, chrome rims and inset pools reflect the same sky.
    vec2 p=local.xy;
    vec3 porcelain=mix(vec3(.40,.64,.85),white,clamp(.69-p.y*.88-p.x*.51,0.,1.));
    vec3 surface=porcelain;
    float grid=max(seam(p.x*7.,.032),seam(p.y*6.,.028));
    float border=max(abs(p.x),abs(p.y));
    float scale=max(fwidth(p.x),fwidth(p.y));
    float detail=1.-smoothstep(.06,.13,scale);
    float ribs=seam((p.x+p.y*.27)*11.,.095);
    float beam=seam(p.y*5.,.04);
    vec3 canopy=mix(deep,sky,clamp(.45-.62*p.y+.22*sin(p.x*12.+p.y*4.),0.,1.));
    canopy=mix(canopy,white,(.42*ribs+.26*beam)*detail);
    // Glazed skylights on terraces, solar panels on angular wings, and a
    // bright surround. All marks are clipped by the actual roof triangles.
    if(facade<.5 || design>.60){
      surface=mix(porcelain,vec3(.19,.42,.65),.37*grid*detail);
      if(border<.413)surface=mix(deep,sky,.18);
      if(border<.39)surface=canopy;
      if(border<.36 && abs(p.x)<.033)surface=white;
      if(border>.416 && border<.447)surface=accent;
      if(abs(p.y-.3)<.055 && abs(p.x)<.37)surface=porcelain;
    }else{
      float rim=design<.41?.33:.24;
      float aa=max(.008,scale*.6);
      float lens=1.-smoothstep(rim-aa,rim+aa,d);
      float deck=1.-smoothstep(.04-aa,.04+aa,abs(d-rim-.079));
      surface=mix(porcelain,accent,.65*deck);
      surface=mix(surface,deep,1.-smoothstep(rim+.03-aa,rim+.03+aa,d));
      surface=mix(surface,canopy+vec3(.38)*pow(max(0.,1.-abs(p.x+p.y*.55+.08)),22.),lens);
    }
    color=scene(surface);
    return;
  }
  vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
  float sun=clamp(dot(normal,normalize(vec3(-.72,.38,.59)))*.5+.5,0.,1.);
  float flank=abs(uv.y*2.-1.);
  float tilt=local.x+local.y;
  float glint=pow(max(0.,1.-abs(uv.y-.18-.27*t)),14.);
  float shine=pow(max(0.,1.-abs(uv.y-.81+.32*t)),28.);
  float horizon=smoothstep(.15,.86,t);
  vec3 glass=mix(deep,sky,clamp(.02+.39*sun+.34*horizon+.12*sin(tilt*7.+t*9.),0.,1.));
  glass+=vec3(.10,.24,.31)*smoothstep(.42,.51,t+.22*tilt)-.08*smoothstep(.58,.8,t+.22*tilt);
  glass+=vec3(.54,.55,.49)*glint+.72*shine;
  vec3 shell=mix(vec3(.35,.62,.81),white,sqrt(sun))+.23*glint+.10*horizon;
  float story=t*floor(3.+design*4.);
  float pane=uv.x*.42;
  float mullion=seam(pane,.045);
  float floorLight=seam(story,.055);
  float gasket=max(seam(pane-.075,.047),seam(story+.077,.037));
  glass=mix(glass,deep,.59*gasket);
  glass=mix(glass,shell,.69*max(mullion,floorLight));
  vec3 paint=glass;
  if(design<.20){
    // Broad white flying ribs frame a swept-back asymmetric glass sail.
    if(flank>.75-.17*sin(5.*t)||abs(uv.y-.82+.57*t)<.055)paint=shell;
    if(abs(uv.y-.82+.57*t)<.012)paint=accent;
  }else if(design<.41){
    // White horizontal ribbons wrap the full perimeter of low pavilions.
    if(fract(t*3.8)>.66)paint=shell;
    if(t>.80&&t<.87)paint=accent;
  }else if(design<.60){
    float ledge=fract(t*3.7);
    if(ledge>.78||flank>.88)paint=shell;
    if(ledge>.10&&ledge<.21)paint=mix(vec3(.17,.60,.15),accent,sun);
  }else if(design<.81){
    float wave=sin(t*5.+tilt*2.);
    if(abs(uv.y-.46-.29*wave)<.08||flank>.84)paint=shell;
    if(abs(uv.y-.46-.29*wave)<.016)paint=accent;
  }else{
    if(t>.68&&t<.77||flank>.90||t<.22&&flank>.45)paint=shell;
    if(t>.78&&t<.825)paint=accent;
  }
  if(t>.938 || (t>.08 && t<.123))paint=shell;
  if(t>.91&&t<.938)paint=accent;
  paint*=mix(vec3(.46,.69,.87),white,smoothstep(0.,6.,world.z));
  if(t>.895 && t<.91)paint=deep;
  color=scene(paint);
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
  function bind(first:number) {
    for(let i=0;i<4;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,4*stride,4*(stride*first+i*4));
      gl.vertexAttribDivisor(i,1);
    }
  }
  const contact=gl.getUniformLocation(program,'contact');
  const view=gl.getUniformLocation(program,'view'), athlete=gl.getUniformLocation(program,'athlete');
  const pass=gl.getUniformLocation(program,'pass');
  const matrix=gl.getUniformLocation(program,'matrix'),growth=gl.getUniformLocation(program,'growth');
  return {dispose,draw(blocks:ReturnType<typeof blockInstances>,changed:boolean,transform:Float32Array,scale:number,focus:ReturnType<typeof skylineView>){
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    if(changed)gl.bufferData(gl.ARRAY_BUFFER,blocks.data,gl.STATIC_DRAW);
    gl.uniformMatrix4fv(matrix,false,transform);
    gl.uniform1f(growth,scale);
    gl.uniform4f(view,focus.width,focus.height,focus.x,focus.y);
    gl.uniform1f(athlete,focus.scale);
    const dpr=gl.drawingBufferHeight/Math.max(1,focus.height);
    gl.uniform3f(contact,(focus.x+focus.width/2)*dpr,(focus.y+focus.height/2)*dpr,focus.scale*dpr);
    bind(blocks.walls);
    gl.uniform1i(pass,2);
    gl.drawArraysInstanced(gl.TRIANGLES,0,3,blocks.roofs);
    gl.uniform1i(pass,1);
    gl.drawArraysInstanced(gl.TRIANGLES,0,3,blocks.roofs);
    bind(0);
    gl.uniform1i(pass,0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*levels,blocks.walls);
    if(blocks.trees){
      bind(blocks.walls+blocks.roofs);
      gl.uniform1i(pass,3);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,100,blocks.trees);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,null);
    gl.bindVertexArray(null);
  }};
}

export function skylineLayer(map:GLMap, footprintLayer:string, tileSource='openmaptiles'): CustomLayerInterface {
  let origin:MercatorCoordinate;
  let blocks=blockInstances([]);
  let device:ReturnType<typeof towerDevice>;
  let dirty=true, changed=false, failed=false, mounted=false;
  let owner:ReturnType<GLMap['getLayer']>;
  const transform=new Float32Array(16);
  const invalidate=()=>{dirty=true;};
  const source=(event:MapSourceDataEvent)=>{if(event.sourceId===tileSource)invalidate();};
  const reset=()=>{device=undefined;changed=true;dirty=true;failed=false;};
  const refresh=()=>{
    if(!mounted||!dirty||failed||map.getZoom()<15||map.getPitch()<1||!map.getLayer(footprintLayer))return;
    dirty=false;
    const center=MercatorCoordinate.fromLngLat(map.getCenter());
    const sites=new Map<string,NonNullable<ReturnType<typeof cityLot>>>();
    const canvas=map.getCanvas();
    // At steep pitch the top corners can be above the horizon. Only query
    // the ground so the viewport polygon never wraps onto the far hemisphere.
    const {clientWidth:w,clientHeight:h}=canvas;
    const bounds:[[number,number],[number,number]]=[[0,map.getPitch()>60?h*.28:0],[w,h]];
    const hits=map.queryRenderedFeatures(bounds,{layers:[footprintLayer]});
    const trees:number[]=[];
    const green=['park','water'].filter(id=>map.getLayer(id));
    if(green.length)for(const hit of map.queryRenderedFeatures(bounds,{layers:green}).slice(0,100)){
      const shape=hit.geometry;
      const polygons=shape.type==='Polygon'?[shape.coordinates]:shape.type==='MultiPolygon'?shape.coordinates:[];
      for(const poly of polygons)gardenEdge(poly[0],center,hit.layer.id==='water',trees);
    }
    for(const hit of hits.slice(0,3200)){
      const shape=hit.geometry;
      const polygons=shape.type==='Polygon'?[shape.coordinates]:shape.type==='MultiPolygon'?shape.coordinates:[];
      for(const polygon of polygons){
        const lot=cityLot(polygon,center);
        if(!lot)continue;
        const key=lot.centre.map(v=>Math.round(v*10)).join(',')+':'+Math.round(lot.width*10);
        sites.set(key,lot);
      }
    }
    const distance=(lot:NonNullable<ReturnType<typeof cityLot>>)=>lot.centre[0]**2+lot.centre[1]**2;
    const nearest=Array.from(sites.values()).sort((a,b)=>distance(a)-distance(b)).slice(0,maxLots);
    origin=center;
    blocks=blockInstances(nearest,trees);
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
      if(!mounted||failed||(!blocks.walls&&!blocks.trees)||map.getPitch()<=0||map.getZoom()<15)return;
      device??=towerDevice(gl);
      if(!device){failed=true;return;}
      const m=defaultProjectionData.mainMatrix, unit=origin.meterInMercatorCoordinateUnits();
      for(let j=0;j<12;j++)transform[j]=m[j]*unit;
      for(let j=0;j<4;j++)transform[j+12]=m[j]*origin.x+m[j+4]*origin.y+m[j+12];
      // Shorten the towers at close inspection, keeping the lane legible.
      const growth=Math.min(1,map.getZoom()-15,map.getPitch()/35,2**(17.25-map.getZoom()));
      device.draw(blocks,changed,transform,growth,skylineView(map));
      changed=false;
    },
  };
}
