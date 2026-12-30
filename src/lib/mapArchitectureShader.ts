import { architectureGLSL, roofGLSL } from './mapArchitecture.ts';

// Each latitude strip duplicates its two ends to produce a degenerate
// connector. A complete crown mesh fits in a single instanced strip.
const sides=16, bands=8, row=2*(sides+1)+2;
export const crownVertices=row*bands;
export const architecture=architectureGLSL+'\n'+roofGLSL;

export const crownVertex=`
void crown(float height){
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
  }
  vec2 p=extent.xy+mat2(extra.x,extra.y,-extra.y,extra.x)*(xy*edge.xy);
  vec4 foot=matrix*vec4(p,0.,1.);
  float rise=mix(edge.z,edge.w,z)*min(height,riseLimit(foot,athlete*.48));
  world=vec3(p,rise);
  gl_Position=matrix*vec4(world,1.);
  local=vec3(xy,z);
  uv=vec2(u,v);
  facade=extent.w;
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
  float sun=daylight(normal);
  float relief=.25+.75*sun;
  float gleam=pow(max(0.,1.-abs(normal.y*.73+normal.x*.56+normal.z*.45-.46)),18.);
  float gleam2=pow(max(0.,1.-abs(normal.y*.8-normal.x*.5+.17)),12.);
  float tint=clamp(.19*sun+.72*z+.14*normal.x,.01,1.);
  vec3 spec=porcelain*(.50*gleam+.22*gleam2);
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
