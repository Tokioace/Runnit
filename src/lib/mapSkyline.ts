import { architecture, crownMaterial, crownVertex, crownVertices, envelopeVertex, nightMaterial } from './mapArchitectureShader.ts';
import {districtPlan,mappedHeight} from './mapArchitectureDistrict.ts';
import {groundInstances} from './mapArchitectureGround.ts';
import {cityLandmarks} from './mapLandmarks.ts';
import {DETAIL_SOURCE,mapDetails} from './mapDetailLayers.ts';
import {tileFootprints} from './mapTileFootprints.ts';
import type {Site} from './mapLandmarkFootprints.ts';
import {landmarkKind} from './mapLandmarkKind.ts';
import {mapNight} from './mapSolar.ts';
import { MercatorCoordinate, type Map as GLMap, type CustomLayerInterface, type MapSourceDataEvent } from 'maplibre-gl';
import { cityLot, blockInstances, stride } from './mapBlocks.ts';

export const SKYLINE_ID='runnit-skyline';
// Share only the public custom-layer transform with the lightweight flight
// overlay. It never needs a second render pass or MapLibre camera internals.
const projections=new WeakMap<GLMap,ArrayLike<number>>();
export function skylineProjection(map:GLMap){return projections.get(map)}
const maxLots=480;
const levels=16;
type SkylineBlocks=ReturnType<typeof blockInstances>&{groundOffset?:number;landmarks?:number};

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
layout(location=5) in vec3 foundation;
uniform bool relief;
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
flat out vec2 tower;
${architecture}
${crownVertex}
${envelopeVertex}
void main(){
  if(pass==5||pass==6){
    // Per-triangle architecture occupies the same vertex stream as the
    // other buildings. Scale a whole model as one, never its bell or roof
    // independently. The fourth component holds its local terrain level.
    vec4 point=gl_VertexID==0?extent:gl_VertexID==1?edge:extra;
    vec4 anchor=matrix*vec4(site.xy,traits.w,1.);
    vec2 gap=(screenAt(anchor)-view.zw)/athlete;
    float room=mix(.22,1.,smoothstep(.2,.62,length(gap)));
    float cap=riseLimit(anchor,athlete*.74);
    float scale=min(growth*room,cap/max(.1,site.z));
    if(pass==6){
      gl_Position=matrix*vec4(point.xy+vec2(.48,.33)*point.z*scale,.06,1.);
      return;
    }
    world=vec3(point.xy,point.w+.12+point.z*scale);
    gl_Position=matrix*vec4(world,1.);
    palette=traits.xyz;
    design=site.w;
    local=vec3(point.xy-site.xy,point.z)/max(site.z,.1);
    return;
  }
  float datum=relief?foundation.x:0.;
  if(pass==3||pass==7){
    // Scale a single tree about its surveyed trunk. Never stretch individual
    // branches toward the runner or shift the base towards a garden centre.
    vec4 root=matrix*vec4(site.xy,datum,1.);
    float gap=length((screenAt(root)-view.zw)/athlete);
    bool shrub=site.w<1.;
    float type=shrub?site.w:site.w-1.;
    float size=mix(.16,1.,smoothstep(.22,.48,gap));
    float h=min(site.z*(shrub?1.32:2.5+type*1.7)*sqrt(growth),riseLimit(root,athlete*.36))*size;
    if(pass==7){
      vec2 p=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
      vec2 pos=site.xy+vec2(.26,.17)*h+site.z*size*p;
      gl_Position=matrix*vec4(pos,.055,1.);
      local=vec3(p,0.);
      return;
    }
    float angle=6.2831853*float((gl_VertexID/2)%13)/12.;
    vec2 dir=vec2(cos(angle),sin(angle));
    int band=gl_VertexID/26+gl_VertexID%2;
    float level=band==0?0.:band==1?.24:.3+.14*float(band-2);
    float r=band==0?.106:band==1?.064:band==2?.59:band==3?.94:band==4?1.:band==5?.84:band==6?.57:0.;
    if(type>.61&&band>=2)r=band==2?1.:band==3?.48:band==4?.74:band==5?.29:band==6?.4:0.;
    if(shrub&&band<2)r=band==0?.45:.61;
    float lobes=1.+.09*sin(5.*angle+type*18.+level*3.);
    vec2 pos=site.xy+dir*site.z*r*lobes*size;
    gl_Position=matrix*vec4(pos,datum+.1+level*h,1.);
    local=vec3(dir,level);
    design=site.w;
    return;
  }
  vec4 base=matrix*vec4(site.xy,datum,1.);
  vec2 delta=(screenAt(base)-view.zw)/athlete;
  // Lower whole lots towards the feet and in the foreground. Preserve the
  // footprint. A narrow street must never move or widen under a GPS fix.
  float lane=length(vec2(delta.x,delta.y*1.23));
  float room=mix(.10,1.,smoothstep(.20,.68,lane));
  float foreground=mix(.42,1.,smoothstep(-.81,.22,base.y/max(.01,base.w)));
  float height=site.z*growth*foreground*room;
  // Keep the rise of long galleries visible in the foreground. Apply
  // the same runner clearance and perspective cap as every other parcel.
  if(traits.z>=32768.)height*=1.74;
  float cap=riseLimit(base,athlete*(traits.y>=65536.?.68:.46));
  height=height*cap/sqrt(height*height+cap*cap);
  design=site.w;
  palette=traits.yzw;
  if(pass==4){crown(height,datum);return;}
  bool roof=pass==1;
  bool shadow=pass==2;
  float t=roof?1.:float(gl_VertexID/2)/${levels-1}.;
  float right=float(gl_VertexID%2);
  vec2 ground=roof && gl_VertexID==2 ? extra.xy:mix(edge.xy,edge.zw,right);
  if(roof && traits.z>=32768.){
    vec2 delta=ground-extent.xy;
    uv=vec2(dot(delta,extra.zw),dot(delta,vec2(-extra.w,extra.z)));
    local=vec3(2.*uv/vec2(extent.z,traits.x),1.);
    vec4 foot=matrix*vec4(ground,datum,1.);
    float z=extent.w*min(height,riseLimit(foot,athlete*(traits.y>=65536.?.70:.48)));
    world=vec3(ground,datum+z);
    gl_Position=matrix*vec4(world,1.);
    return;
  }
  vec2 n=(ground-site.xy)/extent.xy;
  vec3 form=envelope(building(design),n,t,fract(design*271.));
  vec2 pos=(ground-site.xy)*mix(vec2(1.),form.xy,extent.z);
  vec4 foot=matrix*vec4(site.xy+pos,datum,1.);
  float rise=t*extent.w*min(height*form.z,riseLimit(foot,athlete*(traits.y>=65536.?.70:.48)));
  float baseZ=relief && t==0.?mix(foundation.y,foundation.z,right):datum;
  world=vec3(site.xy+pos,baseZ+rise);
  if(shadow)world=vec3(ground+vec2(.23,.18)*height,.07);
  gl_Position=matrix*vec4(world,1.);
  local=vec3(n,t);
  uv=roof?vec2(dot(pos,extra.zw),dot(pos,vec2(-extra.w,extra.z))):
    vec2(extra.x+right*extra.y,mix(extra.z,extra.w,right));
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
flat in vec2 tower;
uniform highp int pass;
uniform vec3 contact;
uniform float night;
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
  vec3 glass=mix(mix(vec3(.58,.88,.97),vec3(.09,.29,.60),night),paint,.28+.72*reveal);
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
${nightMaterial}
void main(){
  if(pass==7){
    float alpha=.33*(1.-smoothstep(.08,1.,dot(local.xy,local.xy)));
    if(alpha<.005)discard;
    color=scene(vec3(.015,.135,.29))*alpha;
    return;
  }
  if(pass==3){
    float sun=dot(local.xy,vec2(-.35,-.18));
    float light=clamp(.09+local.z*.93+sun,0.,1.);
    float rim=1.-smoothstep(.0,.11,abs(local.z-.73+sun*.34));
    vec3 tip=mix(vec3(.8,1.,.14),vec3(.1,.98,.69),max(.0,design-1.));
    vec3 leaves=mix(vec3(.006,.27,.25),tip,light*light);
    leaves+=rim*rim*light*vec3(.20,.19,.28);
    if(design>1.&&local.z<.24)leaves=vec3(.29,.43,.45)*(.78+sun);
    vec3 moon=leaves*vec3(.14,.46,.74)+vec3(.01,.038,.11);
    moon+=rim*vec3(.025,.24,.21)*light;
    color=scene(mix(leaves,moon,night));
    return;
  }
  if(pass==2){color=scene(mix(vec3(.03,.25,.52),vec3(.009,.02,.08),night))*.26;return;}
  if(pass==6){color=scene(mix(vec3(.01,.17,.39),vec3(.003,.01,.05),night))*.31;return;}
  vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
  if(pass==5){
    float sun=daylight(vec3(normal.xy,abs(normal.z)));
    float above=abs(normal.z);
    float rim=pow(max(0.,1.-abs(normal.y*.80-normal.x*.5+.17)),12.);
    float ao=.81+.19*smoothstep(.0,.32,local.z);
    vec3 pearl=palette*mix(vec3(.42,.61,.86),vec3(1.10,1.08,1.03),sun)*ao;
    pearl+=.13*rim*vec3(.61,.94,1.)+.04*above;
    vec3 dark=palette*vec3(.18,.37,.61)*(.58+.62*sun)+vec3(.006,.026,.072);
    // Reflected sky and bands of pearl in the coloured glazing. Preserve
    // the field markings and grass on horizontal surfaces.
    float blueGlass=smoothstep(.055,.36,palette.b-palette.r)*(.93-.70*above);
    float band=local.z+.19*normal.y-.11*normal.x;
    float spec=pow(max(0.,1.-abs(band-.67)),14.);
    float skyRef=smoothstep(.41,.6,band)+.17*sin(15.*local.x+local.y*8.);
    float glint=pow(max(0.,1.-abs(normal.y*.78+normal.x*.56+normal.z*.45-.46)),18.);
    pearl=mix(pearl,mix(ink,palette*1.14+.09,.19+.67*local.z)+spec*vec3(.39,.66,.85)+
      skyRef*vec3(.01,.12,.17)+glint*.35,blueGlass);
    vec3 lamp=palette*(1.4+.12*sun)+.12*vec3(.18,.64,.95)+blueGlass*spec*.38;
    color=scene(mix(pearl+design*.06,mix(dark,lamp,design),night));
    return;
  }
  if(pass==4){
    vec3 glass=glassCrown(normal);
    if(night>0.)glass=mix(glass,crownLights(glass,normal),night);
    color=scene(glass);
    return;
  }
  float t=local.z;
  int kind=building(design);
  int residence=int(palette.x)>>16;
  int skin=int(palette.x)&65535;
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
  if(kind==CRYSTAL||kind==TWIN)shell=mix(shell,porcelain,.47);
  if(kind==OBSERVATORY||kind==MARINA)sky=mix(sky,lagoon,.46);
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
    float lightwell=0.;
    int plan=deck&7;
    if(kind==GARDEN||kind==TERRACES)plan=0;
    if(kind==LAGOON)plan=1;
    if(kind==BIOSPHERE)plan=3;
    int gallery=deck>>15;
    if(gallery!=0){
      // The glass is a separate raised mesh. Give it an uncluttered
      // foundation with curved soffits instead of repeated roof decals.
      vec2 relative=local.xy-vec2(.036,.16);
      float inner=gallery==1?length(relative):max(abs(relative.x),abs(relative.y));
      float shadow=1.-smoothstep(.81,1.43,inner);
      float track=gallery==1?length(local.xy):border;
      float trim=lightStrip(track-1.19,.027);
      surface=mix(shell,porcelain,.64)-.066*detail*seam((uv.x+.29*uv.y)/4.3,.019);
      surface-=.046*detail*seam(uv.y/2.5,.024);
      surface=mix(surface,mix(sky,accent,.51),trim);
      surface=mix(surface,mix(deep,sky,.31),.69*shadow);
      lightwell=trim*.88;
    }else if(plan<=1){
      // Glazed galleries repeat in metres along the street-facing wing.
      // A folded pearl sill catches the sun, with a thin strip of colour
      // under the near edge. Fade subpixel frames before the glass itself.
      float pitch=9.+5.*shift;
      float bay=13.+7.*k;
      float lane=uv.y-(plan==0?1.7:0.);
      float row=floor(lane/pitch+.5);
      float across=lane-pitch*row;
      float along=uv.x+mod(row,2.)*bay*.5;
      float span=along-bay*floor(along/bay+.5);
      float radius=plan==0?1.05:1.55+.75*shift;
      bool fins=tint<.43;
      float sweep=(fins?-.65:.38)*across;
      float taper=span/bay*(fins?.37:-.61);
      vec2 bevel=abs(vec2(span+sweep,across))-vec2(bay*(.24+.08*tint),radius*(1.+taper));
      float fillet=radius*(fins?.12:.29);
      float pane=length(max(bevel+fillet,0.))+min(max(bevel.x,bevel.y)+fillet,0.)-fillet;
      float blur=clamp(.54*max(fwidth(uv.y),fwidth(uv.x)),.048,1.3);
      float joint=seam((span+sweep)*6./bay,.041);
      float blade=(span+sweep*.51)*8./bay;
      float brace=seam(blade,.136);
      float shade=seam(blade+.18,.17);
      float arc=clamp(.5+.5*across/radius,0.,1.);
      float shine=1.-smoothstep(.0,.17,abs(arc-.68+.21*span/bay));
      vec3 glass=mix(deep,mix(sky,lagoon,.13),.24+.74*arc)+.38*shine*porcelain;
      if(fins)glass=mix(glass*(1.-.72*shade),porcelain,brace);
      else glass=mix(glass,porcelain,.58*joint);
      surface=mix(shell,porcelain,fins?.81:.59)-.066*detail*max(seam(uv.x/4.,.019),seam(uv.y/3.,.018));
      if(plan==0){
        float planting=max(abs(across+pitch*.28)-pitch*.174,abs(span+.33*across)-bay*.41);
        surface=mix(surface,lawn,1.-smoothstep(-blur,blur,planting));
      }
      vec3 sill=mix(vec3(.24,.45,.62),porcelain,smoothstep(.07,.53,pane));
      float trim=(1.-smoothstep(.09,.13+blur,abs(pane-.59)))*smoothstep(.02,.4,across);
      sill=mix(sill,accent,trim);
      surface=mix(surface,sill,1.-smoothstep(.93-blur,.93+blur,pane));
      float window=1.-smoothstep(-blur,blur,pane);
      surface=mix(surface,glass,window);
      lightwell=window*(.24+.46*shine+.21*joint)*(fins?1.-brace:1.)+.56*trim;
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
    vec3 roof=mix(mix(sky,porcelain,.54),surface,.45+.55*detail);
    if(night>0.){
      vec3 trim=nightTrim();
      float edge=1.-smoothstep(.0,.11,abs(border-.418));
      vec3 glow=trim*(lightStrip(border-.418,.018)+.24*edge*edge)+.36*vec3(.3,.57,1.)*grid*detail;
      // One pair of lights on the parapet. The deck orientation changes
      // from lot to lot, but stays fixed while orbiting the neighbourhood.
      glow+=beacon((vec2(abs(p.x),p.y)-.418)*41.,mix(trim,vec3(1.,.15,.27),step(.72,shift)));
      glow+=mix(lagoon,sky,.45)*lightwell;
      roof=mix(roof,moonlight(roof)+glow,night);
    }
    color=scene(roof);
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
  if(residence!=0)floors=residence==2?4.+float(skin&3):2.+float(skin&1);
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
  if(residence!=0){
    // Curved white balcony fascias, glass rails, planted edges and
    // individually lit entrances distinguish homes from office towers.
    float floorY=fract(story);
    float bay=residence==3?fract(uv.x/6.):uv.y;
    float door=abs(bay-.5);
    if(floorY<.17)paint=mix(porcelain,shell,.32);
    if(floorY<.035)paint=lagoon;
    if(floorY>.17&&floorY<.39&&story>=1.){
      paint=mix(glass,lagoon,.46);
      if(floorY>.34)paint=porcelain;
      if(fract(bay*2.+t*.72)<.33&&floorY<.28)paint=vec3(.55,.93,.12);
    }
    if(story<1.&&door<.125){
      paint=mix(blue,ink,.68);
      if(door>.105||floorY>.78)paint=porcelain;
      if(floorY>.78&&floorY<.87)paint=lagoon;
    }
  }
  paint*=mix(vec3(.52,.73,.85),porcelain,smoothstep(.0,.42,t));
  vec3 wall=mix(mix(deep,sky,.3+.44*sun),paint,.46+.54*detail);
  if(night>0.)wall=mix(wall,windowLights(wall,pane,story,t,flank,glint+.72*shine),night);
  color=scene(wall);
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
  function bind(first:number,groundOffset:number) {
    for(let i=0;i<stride/4;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,4*stride,4*(stride*first+i*4));
      gl.vertexAttribDivisor(i,1);
    }
    if(groundOffset){
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5,3,gl.FLOAT,false,12,4*(groundOffset+3*first));
      gl.vertexAttribDivisor(5,1);
    }
  }
  const relief=gl.getUniformLocation(program,'relief');
  const contact=gl.getUniformLocation(program,'contact');
  const view=gl.getUniformLocation(program,'view'), athlete=gl.getUniformLocation(program,'athlete');
  const pass=gl.getUniformLocation(program,'pass');
  const night=gl.getUniformLocation(program,'night');
  const matrix=gl.getUniformLocation(program,'matrix'),growth=gl.getUniformLocation(program,'growth');
  return {dispose,draw(blocks:SkylineBlocks,changed:boolean,transform:Float32Array,scale:number,focus:ReturnType<typeof skylineView>,dark:number){
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    if(changed)gl.bufferData(gl.ARRAY_BUFFER,blocks.data,gl.STATIC_DRAW);
    const groundOffset=blocks.groundOffset??0;
    gl.uniform1i(relief,groundOffset?1:0);
    if(!groundOffset)gl.disableVertexAttribArray(5);
    gl.uniformMatrix4fv(matrix,false,transform);
    gl.uniform1f(growth,scale);
    gl.uniform1f(night,dark);
    gl.uniform4f(view,focus.width,focus.height,focus.x,focus.y);
    gl.uniform1f(athlete,focus.scale);
    const dpr=gl.drawingBufferHeight/Math.max(1,focus.height);
    gl.uniform3f(contact,(focus.x+focus.width/2)*dpr,(focus.y+focus.height/2)*dpr,focus.scale*dpr);
    bind(blocks.walls,groundOffset);
    // The offset shadow is planar. It would float over a downhill road.
    if(!groundOffset){
      gl.uniform1i(pass,2);
      gl.drawArraysInstanced(gl.TRIANGLES,0,3,blocks.roofs);
    }
    gl.uniform1i(pass,1);
    gl.drawArraysInstanced(gl.TRIANGLES,0,3,blocks.roofs);
    bind(0,groundOffset);
    gl.uniform1i(pass,0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*levels,blocks.walls);
    if(blocks.trees){
      bind(blocks.walls+blocks.roofs,groundOffset);
      if(!groundOffset){
        gl.uniform1i(pass,7);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,blocks.trees);
      }
      gl.uniform1i(pass,3);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,7*26,blocks.trees);
    }
    if(blocks.crowns){
      bind(blocks.walls+blocks.roofs+blocks.trees,groundOffset);
      gl.uniform1i(pass,4);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,crownVertices,blocks.crowns);
    }
    if(blocks.landmarks){
      bind(blocks.walls+blocks.roofs+blocks.trees+blocks.crowns,0);
      gl.disableVertexAttribArray(5);
      if(!groundOffset){
        // Project the whole silhouette onto flat streets. Equal-depth
        // fragments must not darken every successive layer of a roof.
        gl.depthFunc(gl.LESS);
        gl.uniform1i(pass,6);
        gl.drawArraysInstanced(gl.TRIANGLES,0,3,blocks.landmarks);
        gl.depthFunc(gl.LEQUAL); // MapLibre's 3D depth mode
      }
      gl.uniform1i(pass,5);
      gl.drawArraysInstanced(gl.TRIANGLES,0,3,blocks.landmarks);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,null);
    gl.bindVertexArray(null);
  }};
}

export function skylineLayer(map:GLMap, footprintLayer:string, tileSource='openmaptiles'): CustomLayerInterface {
  let origin:MercatorCoordinate;
  let blocks:SkylineBlocks=blockInstances([]);
  let device:ReturnType<typeof towerDevice>;
  let dirty=true, changed=false, failed=false, mounted=false;
  let groundVersion=0,sceneVersion=0;
  let detailSet=mapDetails(map);
  let owner:ReturnType<GLMap['getLayer']>;
  const transform=new Float32Array(16);
  const invalidate=()=>{dirty=true;};
  // setTerrain also fires on removal or an exaggeration change. An old
  // snapshot must never restore a flat city on a newly raised surface.
  const terrain=()=>{groundVersion++;invalidate();};
  const source=(event:MapSourceDataEvent)=>{
    if(event.sourceId===tileSource||event.sourceId===DETAIL_SOURCE)invalidate();
    // Keep the last sampled foundations visible while panning across a
    // tile seam. Only switching relief on or off changes the datum.
    else if(event.sourceId && event.sourceId===map.getTerrain?.()?.source)invalidate();
  };
  const reset=()=>{device=undefined;changed=true;dirty=true;failed=false;};
  const remember=()=>{
    if(!origin || (!blocks.walls&&!blocks.landmarks) || map.getPitch()<=0 || map.getZoom()<15)return;
    const saved=blocks,centre=origin,layer=owner,version=sceneVersion,survey=detailSet;
    return ()=>{
      if(survey!==mapDetails(map))return;
      if(!mounted || failed || layer!==owner || scenes.get(map)!==remember || blocks===saved || version!==groundVersion)return;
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
    const districts=districtPlan(center);
    const sites=new Map<string,Site>();
    const canvas=map.getCanvas();
    // At steep pitch the top corners can be above the horizon. Only query
    // the ground so the viewport polygon never wraps onto the far hemisphere.
    const {clientWidth:w,clientHeight:h}=canvas;
    const bounds:[[number,number],[number,number]]=[[0,map.getPitch()>56?h*.28:0],[w,h]];
    const hits=map.queryRenderedFeatures(bounds,{layers:[footprintLayer]});
    const trees:number[]=[];
    const green=['park','water'].filter(id=>map.getLayer(id));
    if(green.length)for(const hit of map.queryRenderedFeatures(bounds,{layers:green}).slice(0,100)){
      const shape=hit.geometry;
      const polygons=shape.type==='Polygon'?[shape.coordinates]:shape.type==='MultiPolygon'?shape.coordinates:[];
      for(const poly of polygons){
        const water=hit.layer.id==='water';
        districts.boundary(poly[0],water);
      }
    }
    for(const {feature:hit,polygon} of tileFootprints(hits.slice(0,3200))){
      const lot=cityLot(polygon,center,hit.id);
      if(!lot)continue;
      const p=hit.properties??{};
      const key=lot.centre.map(v=>Math.round(v*10)).join(',')+':'+Math.round(lot.width*10);
      sites.set(key,{...lot,kind:landmarkKind(p,'building'),
        zoningFallback:(!p.building||p.building==='yes')&&(!p.class||p.class==='building'),
        sourceHeight:mappedHeight(p.render_height??p.height)});
    }
    const distance=(lot:NonNullable<ReturnType<typeof cityLot>>)=>lot.centre[0]**2+lot.centre[1]**2;
    const nearest=Array.from(sites.values()).sort((a,b)=>distance(a)-distance(b)).slice(0,maxLots);
    origin=center;
    detailSet=mapDetails(map);
    const {regular,triangles}=cityLandmarks(map,tileSource,origin,nearest,trees);
    const flat=blockInstances(districts.apply(regular),trees);
    const buildings=map.getTerrain?.()?groundInstances(flat,origin,map):flat;
    if(triangles.length){
      // Ground attributes use a separate tail. Keep that offset in sync.
      const data=new Float32Array(buildings.data.length+triangles.length);
      data.set(buildings.data.subarray(0,flat.data.length));
      data.set(triangles,flat.data.length);
      const offset=flat.data.length+triangles.length;
      data.set(buildings.data.subarray(flat.data.length),offset);
      blocks={...buildings,data,landmarks:triangles.length/stride,
        groundOffset:buildings===flat?0:offset};
    }else blocks=buildings;
    sceneVersion=groundVersion;
    changed=true;
    map.triggerRepaint();
  };
  // A full style replacement (retry or offline fallback) may drop the old
  // style without invoking onRemove. Retire only that exact layer instance.
  function retire(){
    if(!mounted)return;
    mounted=false;
    if(scenes.get(map)===remember){scenes.delete(map);projections.delete(map);}
    map.off('idle',refresh);
    map.off('moveend',invalidate);
    map.off('sourcedata',source);
    map.off('terrain',terrain);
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
      map.on('terrain',terrain);
      map.on('webglcontextrestored',reset);
    },
    onRemove:retire,
    render(gl,{defaultProjectionData}){
      if(mounted && map.getPitch()>0 && map.getZoom()>=15)projections.set(map,defaultProjectionData.mainMatrix);
      if(!mounted||failed||sceneVersion!==groundVersion||(!blocks.walls&&!blocks.trees&&!blocks.landmarks)||map.getPitch()<=0||map.getZoom()<15)return;
      device??=towerDevice(gl);
      if(!device){failed=true;return;}
      const m=defaultProjectionData.mainMatrix, unit=origin.meterInMercatorCoordinateUnits();
      // The XY offsets still refer to the last idle origin. MapLibre
      // scales altitude at the current camera latitude even mid-pan.
      const vertical=blocks.groundOffset?MercatorCoordinate.fromLngLat(map.getCenter()).meterInMercatorCoordinateUnits():unit;
      for(let j=0;j<12;j++)transform[j]=m[j]*(j<8?unit:vertical);
      for(let j=0;j<4;j++)transform[j+12]=m[j]*origin.x+m[j+4]*origin.y+m[j+12];
      // Shorten the towers at close inspection, keeping the lane legible.
      const growth=Math.min(1,map.getZoom()-15,map.getPitch()/35,2**(17.25-map.getZoom()));
      device.draw(blocks,changed,transform,growth,skylineView(map),mapNight(map));
      changed=false;
    },
  };
}
