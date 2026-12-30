import { architectureGLSL, roofGLSL } from './mapArchitecture.ts';

// Each latitude strip duplicates its two ends to produce a degenerate
// connector. A complete crown mesh fits in a single instanced strip.
const sides=16, bands=8, row=2*(sides+1)+2;
export const crownVertices=row*bands;
export const architecture=architectureGLSL+'\n'+roofGLSL;

// Keep the window pattern fixed to the building's existing metre UVs.
// No frame clock, scrolling texture or extra transparent draw is required.
export const nightMaterial=`
vec3 moonlight(vec3 daylightColor){
  return vec3(.018,.049,.15)+daylightColor*vec3(.18,.32,.49);
}
float lightStrip(float distanceToLine,float width){
  float aa=max(.0001,fwidth(distanceToLine));
  float edge=max(width,.54*aa);
  return (1.-smoothstep(edge*.29,edge+aa*.65,abs(distanceToLine)))*min(1.,width*2.7/aa);
}
// The roof, podium and tower on one plot share a single accent.
vec3 nightTrim(){
  float k=palette.z;
  if(k<.055)return vec3(1.,.12,.33);
  if(k<.13)return vec3(.69,.27,1.);
  if(k>.94)return vec3(.67,1.,.13);
  return mix(vec3(.13,.58,1.),vec3(.05,1.,.91),k);
}
// A tiny centre and a softer falloff, both confined to the actual mesh.
vec3 beacon(vec2 delta,vec3 tint){
  vec2 width=max(vec2(1.),.92*fwidth(delta));
  float d=length(delta/width);
  float fade=1.-smoothstep(2.,6.,max(width.x,width.y));
  return fade*(tint*(1.-smoothstep(.0,3.8,d))*.84+
    (tint+.46)*(1.-smoothstep(.18,1.22,d)));
}
vec3 litBays(vec2 grid,vec2 aa){
  vec2 cell=floor(grid+.5);
  vec3 h=fract(vec3(cell,palette.z*127.)*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  float occupancy=fract((h.x+h.y)*h.z);
  vec2 size=vec2(.27+.1*palette.z,.29-.08*palette.z);
  vec2 face=1.-smoothstep(size-.04-aa*.46,size+.04+aa*.46,abs(grid-cell));
  vec3 light=occupancy>.58+.20*palette.z?vec3(1.,.66,.25):vec3(.21,.85,1.);
  float on=smoothstep(.19,.42,occupancy);
  return light*on*(.08+face.x*face.y*(.59+.40*occupancy));
}
// Blend whole banks of windows in before individual panes fall below
// two pixels. Beyond that, keep their average glow instead of aliasing.
vec3 windows(vec2 grid){
  vec2 aa=fwidth(grid);
  float scale=max(aa.x,aa.y);
  vec3 rooms=litBays(grid,aa);
  vec3 banks=litBays(grid*.375+.5,aa*.375);
  vec3 lights=mix(rooms,banks,smoothstep(.27,.58,scale));
  return mix(lights,vec3(.11,.18,.22),smoothstep(1.05,2.1,scale));
}
vec3 crownLights(vec3 glass,vec3 normal){
  int shape=int(tower.x);
  float z=local.z;
  float band=lightStrip(z-.82,.028);
  float base=lightStrip(z-.15,.021);
  float ribs=seam(uv.x*12.+.5,.034);
  vec3 trim=nightTrim();
  vec3 reflection=glass*glass*vec3(.25,.36,.56);
  float horizon=z+.24*normal.x-.14*normal.y;
  float sheen=1.-smoothstep(.0,.24,abs(horizon-.62));
  vec3 lit=moonlight(glass)+reflection+trim*(.76*band+.51*base+.27*ribs);
  lit+=vec3(.12,.34,.48)*sheen+vec3(.34,.48,.51)*lightStrip(horizon-.69,.027);
  if(shape==FIN || shape==COLUMN){
    float side=smoothstep(.125,.22,uv.y)*(1.-smoothstep(.78,.875,uv.y));
    lit+=.83*side*windows(vec2(uv.x*20.,(uv.y-.125)*9.));
  }
  // Only the tallest component gets a navigation light. Sloping fins
  // peak at the negative X edge. Round domes converge at the pole.
  if(tower.y>.98 && int(facade)!=LEAF && shape!=HALO){
    vec2 delta=(uv-vec2(.5,.875))*vec2(34.,16.);
    if(shape==ORB || shape==SPIRE)delta=local.xy*7.;
    if(shape==ARCH)delta=vec2(38.*(uv.x-.25),12.*(z-1.));
    lit+=beacon(delta,vec3(1.,.12,.20))*smoothstep(.74,.94,z);
  }
  return lit;
}
vec3 windowLights(vec3 wall,float pane,float story,float t,float flank,float gleam){
  float visible=smoothstep(.07,.17,t)*(1.-smoothstep(.83,.94,t));
  vec3 room=moonlight(wall)+wall*.09+visible*windows(vec2(pane,story));
  room+=vec3(.13,.24,.31)*gleam;
  float sill=1.-smoothstep(0.,.20,abs(t-.10));
  float rim=lightStrip(t-.93,.023)+.75*lightStrip(t-.105,.022);
  float rail=lightStrip(flank-.965,.036);
  return room+nightTrim()*(.94*rim+.52*rail+.32*sill*sill);
}
`;

export const crownVertex=`
void crown(float height,float datum){
  int ix=clamp(gl_VertexID%${row}-1,0,${row-3});
  float u=float(ix/2)/${sides}.;
  float v=float(gl_VertexID/${row}+ix%2)/${bands}.;
  int shape=int(extent.z);
  float a=6.2831853*u;
  vec2 dir=vec2(cos(a),sin(a));
  vec2 xy=dir;
  float z=v;
  if(shape==ORB){
    xy*=sin(v*3.14159265);
    z=.5-.5*cos(v*3.14159265);
  }else if(shape==HALO || shape==ARCH){
    float b=6.2831853*v;
    float tube=shape==ARCH?.15:.19;
    float r=1.-tube+tube*cos(b);
    if(shape==ARCH){
      xy=vec2(r*dir.x,sin(b));
      z=.5+.5*dir.y*r;
    }else{
      xy*=r;
      z=.5+.5*sin(b);
    }
  }else{
    // At v=0 and v=1 the cap closes towards the axis. The side bands
    // use a separate z so a tapered fin keeps a sharp, slanted roof.
    z=clamp((v-.125)/.75,0.,1.);
    float radius=smoothstep(0.,.125,v)*(1.-smoothstep(.875,1.,v));
    if(shape==FIN){
      xy/=(max(abs(dir.x),abs(dir.y))+.035);
      xy*=1.-.19*z;
      z*=1.-extra.z*(.5+.5*xy.x*radius);
    }
    if(shape==SPIRE)radius*=1.-.91*sqrt(z);
    xy*=radius;
    if(shape==FIN && extra.w!=0.){
      // Swept shell profile. The caps have their own centre vertices.
      // Use the collapsed position so the centre cannot tear at the seam.
      float span=xy.x*extra.w;
      float crest=.54+.43*span+.11*(1.-xy.y*xy.y)+.11*sin(span*3.1);
      if(int(facade)==PEARL)z=.81+.19*z;
      z*=clamp(crest,.09,1.);
    }
  }
  vec2 p=extent.xy+mat2(extra.x,extra.y,-extra.y,extra.x)*(xy*edge.xy);
  vec4 foot=matrix*vec4(p,datum,1.);
  float rise=mix(edge.z,edge.w,z)*min(height,riseLimit(foot,athlete*(traits.y>=65536.?.70:.48)));
  world=vec3(p,datum+rise);
  gl_Position=matrix*vec4(world,1.);
  local=vec3(xy,z);
  uv=vec2(u,v);
  facade=extent.w;
  tower=vec2(extent.z,edge.w);
}
`;

// One envelope per parcel, including concave lots. Recesses and fillets
// are restricted to convex outlines. Vertical lots still receive the same
// facade, deck, and, where it fits, a separate architectural crown.
export const envelopeVertex=`
vec3 envelope(int kind,vec2 n,float t,float seed){
  float back=0., roundness=0., slope=1.;
  float side=seed>.5?1.:-1.;
  if(kind==SAIL){
    back=(.12*t+.69*t*t*t)*(1.-.36*side*n.x);
    slope=.73+.52*side*n.x;
    roundness=.85;
  }else if(kind==TERRACES){
    back=.26*smoothstep(.266,.333,t)+.25*smoothstep(.533,.60,t)+.20*smoothstep(.80,.867,t);
    back*=1.-.39*side*n.y;
  }else if(kind==CRYSTAL){
    // Faceted shoulders and an oblique glass blade.
    back=.06*t+.19*smoothstep(.52,.67,t)+.29*smoothstep(.79,.99,t);
    slope=.79+side*.4*n.y;
  }else if(kind==MARINA){
    back=.18*sin(3.14*t);
    slope=.94+.12*n.y;
    roundness=.54;
  }else if(kind==TWIN || kind==ATRIUM){
    back=.11*sin(3.14*t);
  }else if(kind==LAGOON){
    back=.10*sin(t*5.)+.11*t;
    roundness=.95;
  }else if(kind==GARDEN){
    back=.10*smoothstep(.31,.38,t)+.07*smoothstep(.69,.75,t);
  }else{
    roundness=kind==ARCADE?.22:1.;
    back=(kind==OBSERVATORY?.40:.16)*sin(t*3.14159);
  }
  // The seven profile fields live in a single exactly representable
  // integer. They determine the cross-section independently of the crown.
  int bits=int(traits.x);
  float inset=.09+.055*float(bits&7);
  float direction=float((bits>>3)&31)*.19634954;
  float flare=.11+.045*float((bits>>8)&7);
  float bend=float((bits>>11)&7)/7.;
  float floors=2.+float((bits>>14)&3);
  float taper=.10+.055*float((bits>>16)&7);
  int mode=(bits>>19)&15;
  vec2 axis=vec2(cos(direction),sin(direction));
  float along=clamp(dot(axis,n),-.68,.68);
  float across=dot(vec2(-axis.y,axis.x),n);
  float sweep=sin(3.14159265*t);
  float terrace=(floor(t*floors)+smoothstep(.59,.9,fract(t*floors)))/floors;
  float pattern;
  if(mode<4)pattern=mix(t*t,terrace,bend);
  else if(mode<8)pattern=sweep*(.53+.47*sin(floors*3.14159*t+across*bend*4.));
  else if(mode<12)pattern=terrace*(1.-along*.74);
  else pattern=sweep*(.66+.34*cos(t*5.+along*5.));
  float fold=smoothstep(.04,.40,t)*abs(across);
  float reduction=inset*pattern+taper*t*(.67+along)+flare*fold*.57;
  if((mode&1)==1)reduction+=.33*flare*terrace*(1.+cos(8.*across+t*floors));
  if((mode&2)==2)reduction+=.18*max(0.,cos(7.*along))*sweep;
  float rim=max(0.,1.-.49/max(.0001,length(n)));
  float corner=1.-mix(roundness,bend,.55)*smoothstep(.0,.32,t)*rim;
  float setback=mix(back,reduction,kind==SAIL||kind==TERRACES?.40:.70);
  if(kind==CRYSTAL||kind==SAIL)slope=clamp(slope+.34*along,.38,1.08);
  return vec3(vec2(clamp((1.-setback)*corner,.09,1.)),slope);
}
`;

// Physically separate glass bays, skybridges and rings. Use one broad
// reflection on the horizon, retaining mullions and ribs on nearby roofs.
export const crownMaterial=`
const vec3 porcelain=vec3(.97,1.,1.);
const vec3 lagoon=vec3(.05,.91,.89);
const vec3 ink=vec3(.013,.094,.28);
const vec3 blue=vec3(.05,.46,.99);
float daylight(vec3 n){
  return clamp(dot(n,normalize(vec3(-.57,-.44,.72)))*.5+.5,0.,1.);
}
vec3 glassCrown(vec3 normal){
  int finish=int(facade);
  float z=local.z;
  bool gallery=int(palette.y)>=32768;
  // Map north points up the screen but Mercator Y grows south. A sunny
  // upper surface must not use the lighting of the underside of the roof.
  if(gallery)normal=-normal;
  float sun=daylight(normal);
  float relief=.25+.75*sun;
  float gleam=pow(max(0.,1.-abs(normal.y*.73+normal.x*.56+normal.z*.45-.46)),18.);
  float gleam2=pow(max(0.,1.-abs(normal.y*.8-normal.x*.5+.17)),12.);
  float tint=clamp(.19*sun+.72*z+.14*normal.x,.01,1.);
  vec3 spec=porcelain*(.50*gleam+.22*gleam2);
  if(gallery){
    if(finish==PEARL||finish==CHROME)return mix(vec3(.20,.52,.73),porcelain,.32+.68*sun)+.42*spec;
    if(finish==LEAF)return mix(vec3(.03,.38,.19),vec3(.53,.87,.10),sun*sun)+.08*gleam;
    if(finish==GOLD)return mix(vec3(.94,.33,.02),vec3(1.,.88,.19),sun)+spec;
    vec3 pane=finish==AQUA?lagoon:finish==COBALT?vec3(.09,.47,.99):vec3(.31,.82,1.);
    float reflection=.5+.5*normal.z;
    float cloud=1.-smoothstep(.0,.21,abs(normal.y-.35*normal.x+.24*local.x+.18));
    vec3 skyglass=mix(ink,pane,clamp(.17+.37*sun+.34*reflection+.14*local.y,0.,1.));
    skyglass+=.27*porcelain*cloud+.23*spec;
    if(int(tower.x)==FIN){
      float rib=seam((local.x+.12*local.y)*4.,.045);
      float edge=smoothstep(.72,.79,abs(local.y));
      return mix(skyglass,porcelain,clamp(.44*rib+.91*edge,0.,1.));
    }
    return mix(skyglass,porcelain,.44*seam(uv.x*16.,.043)+.21*seam(z*4.,.04));
  }
  if(finish==LEAF){
    return mix(vec3(.015,.23,.14),vec3(.53,.94,.045),clamp(.67*sun+.35*z,0.,1.))+.11*gleam;
  }
  if(finish==PEARL){
    vec3 pearl=mix(vec3(.10,.34,.62),porcelain,smoothstep(.04,.77,sun))+.27*spec;
    if(building(design)==ARCADE && abs(uv.y-.70)<.065)pearl=lagoon;
    return pearl;
  }
  if(finish==CHROME){
    return mix(vec3(.15,.43,.70),porcelain,smoothstep(.2,.52,sun))+spec*.46;
  }
  if(finish==GOLD)return mix(vec3(.99,.31,.05),vec3(1.,.92,.17),tint)+spec;
  vec3 top=finish==AQUA?lagoon:finish==COBALT?vec3(.06,.32,.94):
    finish==VIOLET?vec3(.46,.20,.89):vec3(.27,.79,1.);
  vec3 glass=mix(ink,top,tint)*(.56+.52*relief);
  float reflection=smoothstep(.29,.52,z+normal.x*.25);
  glass+=.21*reflection*top;
  float vertical=seam(uv.x*16.+.5,.04);
  float horizontal=seam(z*6.,.048);
  if(building(design)==TWIN || building(design)==OBSERVATORY){
    glass+=.15*horizontal;
    if(abs(local.x)>.70 && abs(local.y)>.70)glass=mix(lagoon,porcelain,.32);
    if(z>.94)glass=porcelain;
  }else if(building(design)==ORBIT){
    if(abs(uv.y-.76)<.105)glass=lagoon;
  }else{
    glass=mix(glass,porcelain,.65*vertical+.22*horizontal);
  }
  return glass+spec;
}
`;
