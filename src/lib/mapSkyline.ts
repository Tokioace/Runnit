import { architecture, crownMaterial, crownVertex, crownVertices, envelopeVertex } from './mapArchitectureShader.ts';
import { MercatorCoordinate, type Map as GLMap, type CustomLayerInterface, type MapSourceDataEvent } from 'maplibre-gl';
import { cityLot, gardenEdge, blockInstances, stride } from './mapBlocks.ts';

export const SKYLINE_ID='runnit-skyline';
const maxLots=480;
const levels=16;

// A map with a visible GPS runner has one protected contact point. Read the
// current canvas size, including compact viewports, rather than enlarging or
// relocating the runner when a wall crosses its line of sight.
const runners=new WeakMap<GLMap,{point:[number,number];node:HTMLCanvasElement}>();
// Reuse the already built geometry on the trip back. The normal idle pass
// replaces it with fresh tiles at rest. No second layer or GPS snapshot.
const scenes=new WeakMap<GLMap,()=>undefined|(()=>void)>();
export function rememberSkyline(map:GLMap){
  return scenes.get(map)?.();
}
function repaintSkyline(map:GLMap){
  // Keep the fix for the next tilt, but only redraw a visible skyline.
  if(map.getLayer(SKYLINE_ID) && map.getPitch()>0 && map.getZoom()>=15)map.triggerRepaint();
}
export function attachSkylineRunner(map:GLMap,point:[number,number],node:HTMLCanvasElement){
  const entry={point,node};
  runners.set(map,entry);
  repaintSkyline(map);
  return ()=>{
    if(runners.get(map)===entry){
      runners.delete(map);
      repaintSkyline(map);
    }
  };
}

export function skylineView(map:GLMap){
  const canvas=map.getCanvas();
  const width=canvas.clientWidth, height=canvas.clientHeight;
  const entry=runners.get(map);
  // MapLibre wraps the marker before projecting it. Match its nearest
  // world at street zoom without changing the registered GPS fix.
  let point=entry?.point;
  if(point && map.getRenderWorldCopies()){
    const delta=map.getCenter().lng-point[0];
    if(Math.abs(delta)>180)point=[point[0]+360*Math.round(delta/360),point[1]];
  }
  const position=point && map.project(point);
  const scale=entry?.node.parentElement?.clientWidth || entry?.node.clientWidth || Math.max(75,Math.min(142,height*.17));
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
layout(location=4) in vec4 traits;
flat out vec3 palette;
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
${architecture}
${crownVertex}
${envelopeVertex}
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
  vec4 base=matrix*vec4(site.xy,0.,1.);
  vec2 delta=(screenAt(base)-view.zw)/athlete;
  // Lower whole lots towards the feet and in the foreground. Preserve the
  // footprint. A narrow street must never move or widen under a GPS fix.
  float lane=length(vec2(delta.x,delta.y*1.23));
  float room=mix(.10,1.,smoothstep(.20,.68,lane));
  float foreground=mix(.42,1.,smoothstep(-.81,.22,base.y/max(.01,base.w)));
  float height=site.z*growth*foreground*room;
  float cap=riseLimit(base,athlete*.46);
  height=height*cap/sqrt(height*height+cap*cap);
  design=site.w;
  palette=traits.yzw;
  if(pass==4){crown(height);return;}
  bool roof=pass==1;
  bool shadow=pass==2;
  float t=roof?1.:float(gl_VertexID/2)/${levels-1}.;
  float right=float(gl_VertexID%2);
  vec2 ground=roof && gl_VertexID==2 ? extra.xy:mix(edge.xy,edge.zw,right);
  vec2 n=(ground-site.xy)/extent.xy;
  vec3 form=envelope(building(design),n,t,fract(design*271.));
  vec2 pos=(ground-site.xy)*mix(vec2(1.),form.xy,extent.z);
  vec4 foot=matrix*vec4(site.xy+pos,0.,1.);
  float rise=t*extent.w*min(height*form.z,riseLimit(foot,athlete*.48));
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
flat in vec3 palette;
flat in float design;
flat in float facade;
uniform highp int pass;
uniform vec3 contact;
out vec4 color;

// Keep the nearby glass visible all the way to the street. Only the
// last few pixels beside the shoes become clear. A large transparent
// circle would expose the grass below the buildings even on narrow roads.
vec4 scene(vec3 paint){
  vec2 p=(gl_FragCoord.xy-contact.xy)/contact.z;
  float y=p.y-clamp(p.y,0.,.11);
  float clearance=length(vec2(p.x,y*1.52));
  float reveal=smoothstep(.15,.32,clearance);
  if(pass==3){
    float silhouette=length(vec2(p.x,p.y-clamp(p.y,.1,.76)));
    reveal*=smoothstep(.16,.29,silhouette);
  }
  float a=mix(pass==3?0.:.36,1.,reveal);
  vec3 glass=mix(vec3(.58,.88,.97),paint,.28+.72*reveal);
  return vec4(glass*a,a);
}
float seam(float x,float width){
  float spread=max(.001,fwidth(x));
  float gap=abs(fract(x)-.5);
  return (1.-smoothstep(max(.0,width-spread*.45),width+spread*.55,gap))*
    (1.-smoothstep(.42,.95,spread));
}
${architecture}
${crownMaterial}
void main(){
  if(pass==3){
    float light=clamp(.17+local.z*.82+dot(local.xy,vec2(-.34,.10)),0.,1.);
    vec3 leaves=mix(vec3(.015,.31,.23),vec3(.31,.77,.024),light);
    leaves=mix(leaves,vec3(.87,1.,.13),pow(light,4.)*(.46+.47*design));
    color=scene(leaves);
    return;
  }
  if(pass==2){color=scene(vec3(.03,.25,.52))*.26;return;}
  vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
  if(pass==4){color=scene(glassCrown(normal));return;}
  float t=local.z;
  int kind=building(design);
  int skin=int(palette.x);
  int deck=int(palette.y);
  float k=palette.z;
  float sun=daylight(normal);
  vec3 deep=mix(vec3(.016,.095,.34),vec3(.01,.29,.34),k);
  vec3 sky=mix(vec3(.12,.57,1.),vec3(.06,.91,.80),k);
  if(k<.12){deep=vec3(.112,.075,.36);sky=vec3(.54,.55,.98);}
  if(k>.88){deep=vec3(.028,.22,.33);sky=vec3(.54,.91,.99);}
  float tint=float((skin>>4)&31)/31.;
  vec3 accent=tint<.18?vec3(1.,.51,.19):tint<.43?vec3(.63,.98,.12):
    tint<.81?lagoon:vec3(.66,.32,.94);
  vec3 shell=mix(vec3(.29,.55,.75),porcelain,sun);
  vec2 p=local.xy;
  float d=length(p);
  float density=max(fwidth(p.x),fwidth(p.y));
  float detail=1.-smoothstep(.052,.15,density);
  if(pass==1){
    // Parametric roof plans. Vary bay spacing, skylight position, planting,
    // ridge orientation and the sun-facing reflection independently.
    if((deck&8)>0)p=p.yx;
    if((deck&16)>0)p.x=-p.x;
    float border=max(abs(p.x),abs(p.y));
    float angle=atan(p.y,p.x+.00001);
    float count=3.+float((deck>>5)&7);
    float shift=float((deck>>8)&15)/15.;
    float split=mix(.19,.42,shift);
    float grid=max(seam(p.x*count,.03),seam(p.y*(count+2.),.025));
    float ribs=seam((p.x+p.y*.23)*count,.068);
    float stripe=seam((p.y-p.x*.19)*count,.035);
    float spokes=seam(angle*count*.15915494,.066);
    vec3 surface=mix(shell,porcelain,.22);
    surface-=.18*detail*grid;
    vec3 steel=mix(ink,porcelain,.42+.38*p.y);
    vec3 canopy=mix(deep,sky,clamp(.45-.62*p.y+.22*sin(p.x*12.+p.y*4.),0.,1.));
    canopy=mix(canopy,porcelain,(.32*ribs+.19*stripe)*detail);
    vec3 lawn=mix(vec3(.03,.46,.20),vec3(.72,.93,.12),.51+.33*p.x-.21*p.y+.19*grid);
    float water=sin(21.*p.y+sin(14.*p.x))*sin(43.*p.y+17.*p.x);
    vec3 pool=mix(vec3(.02,.36,.83),lagoon,.42-.6*p.x)+.21*water*detail;
    int plan=deck&7;
    if(kind==GARDEN||kind==TERRACES)plan=0;
    if(kind==LAGOON)plan=1;
    if(kind==BIOSPHERE)plan=3;
    if(plan==0){
      if(border<.425)surface=lawn;
      if(abs(p.x+.14)<.07||abs(p.y-.20)<.04)surface=porcelain;
      if(length(p-vec2(.17,-.11))<.173)surface=pool;
    }else if(plan==1){
      float inlet=length(vec2(p.x*1.12,p.y+.10*sin(p.x*6.)));
      if(inlet<.385)surface=ink;
      if(inlet<.351)surface=pool;
      if(inlet>.38&&inlet<.423&&p.y<.32)surface=accent;
    }else if(plan==2){
      if(border<.42 && abs(p.x)>.04)surface=canopy;
      if(abs(p.y)<.045)surface=steel;
      if(abs(p.x-.34)<.024)surface=accent;
    }else if(plan==3){
      if(d<split+.085)surface=steel;
      if(d<split)surface=mix(canopy,porcelain,spokes*.57*detail);
      if(d>split+.015 && d<split+.048)surface=accent;
    }else if(plan==4){
      if(border<.44)surface=canopy;
      if(abs(p.x-p.y)<.09||abs(p.x+p.y)<.055)surface=shell;
    }else if(plan==5){
      if(abs(p.y)<.35 && border<.42)surface=mix(deep,canopy,.6);
      if(abs(p.y)<.32 && border<.42)surface=mix(surface,porcelain,.90*seam(p.x*count,.12));
    }else if(plan==6){
      if(p.x<.18&&p.y<.32&&border<.41)surface=lawn;
      if(abs(p.x-.29)<.12 && abs(p.y)<.4)surface=canopy;
    }else{
      if(border<.415)surface=mix(steel,deep,.41);
      if(border<.35)surface=porcelain;
      if(border<split*.82)surface=canopy;
    }
    color=scene(mix(mix(sky,porcelain,.54),surface,.45+.55*detail));
    return;
  }
  float flank=abs(uv.y*2.-1.);
  float tilt=local.x+local.y;
  float glint=pow(max(0.,1.-abs(uv.y-.18-.27*t)),14.);
  float shine=pow(max(0.,1.-abs(uv.y-.81+.32*t)),28.);
  float horizon=smoothstep(.15,.86,t);
  vec3 glass=mix(deep,sky,clamp(.06+.31*sun+.34*horizon+.11*sin(tilt*7.+t*9.),0.,1.));
  glass+=vec3(.10,.18,.26)*smoothstep(.42,.51,t+.22*tilt)-.08*smoothstep(.58,.8,t+.22*tilt);
  glass+=(vec3(.35,.38,.45)*glint+.35*shine)*(.44+.56*detail);
  shell+=.14*glint+.09*horizon;
  float floors=2.+float((skin>>9)&7);
  float story=t*floors;
  float pane=uv.x*(.22+.042*float((skin>>12)&7));
  float mullion=seam(pane,.055);
  float floorLight=seam(story,.066);
  float gasket=max(seam(pane-.075,.047),seam(story+.077,.037));
  glass=mix(glass,deep,.47*gasket);
  glass=mix(glass,shell,.56*max(mullion,floorLight));
  vec3 paint=glass;
  int cladding=skin&7;
  if(kind==SAIL)cladding=0;
  if(kind==TERRACES)cladding=2;
  if(kind==CRYSTAL)cladding=5;
  float bend=float((skin>>6)&7)*.034+.1;
  float a=abs(uv.y-.5-.32*cos(4.2*t+.45));
  float wave=abs(uv.y-.46-bend*sin(t*5.+tilt*2.));
  float shellBand=seam(story*.5,.16);
  if(cladding==0){
    if(flank>.75-.17*sin(5.*t)||a<.084)paint=shell;
    if(a<.018)paint=accent;
  }else if(cladding==1){
    paint=mix(glass,shell,shellBand);
    if(t>.80&&t<.87)paint=accent;
  }else if(cladding==2){
    float ledge=fract(t*3.75);
    if(ledge>.78||flank>.88)paint=shell;
    if(ledge>.08&&ledge<.27)paint=mix(vec3(.02,.39,.17),vec3(.59,.98,.06),sun);
  }else if(cladding==3){
    if(wave<.084||flank>.84)paint=shell;
    if(wave<.018)paint=accent;
  }else if(cladding==4){
    paint=mix(shell,glass,smoothstep(.15,.28,flank));
    if(flank<.062)paint=accent;
  }else if(cladding==5){
    paint=mix(deep,glass,.59);
    if(abs(flank-.53+.31*t)<.055||flank>.90)paint=shell;
    if(abs(flank-.40+.31*t)<.027)paint=lagoon;
  }else if(cladding==6){
    paint=mix(glass,shell,.83*seam(pane*.39+.21*t,.14));
    if(t<.12||t>.87)paint=deep;
  }else{
    if(t>.65&&t<.77||flank>.90||t<.22&&flank>.45)paint=shell;
    if(t>.78&&t<.825)paint=accent;
  }
  if(t>.94 || (t>.08 && t<.123))paint=shell;
  if(t>.91&&t<.94&&(skin&8)>0)paint=accent;
  paint*=mix(vec3(.52,.73,.85),porcelain,smoothstep(.0,.42,t));
  color=scene(mix(mix(deep,sky,.3+.44*sun),paint,.46+.54*detail));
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
    for(let i=0;i<stride/4;i++){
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
    if(blocks.crowns){
      bind(blocks.walls+blocks.roofs+blocks.trees);
      gl.uniform1i(pass,4);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,crownVertices,blocks.crowns);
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
  const remember=()=>{
    if(!origin || !blocks.walls || map.getPitch()<=0 || map.getZoom()<15)return;
    const saved=blocks,centre=origin,layer=owner;
    return ()=>{
      if(!mounted || failed || layer!==owner || scenes.get(map)!==remember || blocks===saved)return;
      blocks=saved;
      origin=centre;
      changed=true;
      dirty=true;
      map.triggerRepaint();
    };
  };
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
    if(scenes.get(map)===remember)scenes.delete(map);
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
      scenes.set(map,remember);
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
