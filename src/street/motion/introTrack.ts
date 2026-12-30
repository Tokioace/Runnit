import {legacyPortrait} from './studio/legacyPortrait.ts';
import type {TrackAthlete} from './studio/teamStadium';
import type {SoleContact} from './studio/teamStride';
import { paint as paintGarment } from './studio/garments.ts';
import { filmPose, victoryPose, victoryArm, heelRecovery } from './introPose.ts';
import { choices, hasVisor, initialLook, type Look } from './settings.ts';

type ReplayHead=ReturnType<typeof import('./studio/replayHead').replayHead>;
type ReplayShoes=ReturnType<ReplayHead['shoes']>;

// A backlit travelling shot. Real depth, foreshortening, occlusion and a
// mirrored track. The same gait drives the cutaway on non-WebGL devices.
const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 pigment;
layout(location=3) in float bone;
uniform vec4 joints[42];
uniform float distanceM;
uniform vec2 twist[42];
uniform vec3 cadence;
uniform vec3 eye;
uniform mat3 camera;
uniform vec2 focal;
uniform float pass;
uniform float take;
out vec3 cut;
out vec3 team;
out vec3 complexion;
flat out float finishKind;
out float centre;
flat out highp int part;
uniform vec3 accent;
uniform vec3 skinTone;
uniform vec4 rivalKit;
uniform vec3 rivalSkin;
out vec3 local;
out vec4 surface;
#ifdef KIT
out float textileLight;
#endif
// Approximate the neighbouring limb as a capsule. A surface facing
// away stays lit even when its vertex happens to be near the joint.
float shelter(vec3 p,vec3 n,vec3 a,vec3 b,float radius){
  vec3 axis=b-a;
  vec3 offset=a+axis*clamp(dot(p-a,axis)/max(1.,dot(axis,axis)),0.,1.)-p;
  float d=length(offset);
  return (1.-smoothstep(radius-3.,radius+25.,d))*smoothstep(-.28,.6,dot(n,offset)/max(1.,d));
}
void main(){
  part=int(bone)%14;
  cut=point;
  centre=float(bone>=14.&&bone<28.);
  team=centre>.5?accent:bone<14.?vec3(.0,.91,1.):vec3(1.,.04,.77);
  complexion=centre>.5?skinTone:bone<14.?vec3(.84,.52,.27):vec3(.72,.39,.2);
  // Fractional indices mark portrait (.0625), leg (.125), skin (.1875),
  // hair (.25), band (.375), visor (.5), shades (.625),
  // split (.4375), shorts (.5625), court (.6875), sleeve (.75) and jersey (.875).
  finishKind=fract(bone);
  vec3 tint=pigment;
#ifdef STUDIO_HEAD
  // Mapped skin carries UVs and either hairline or portrait coverage (.8125).
  if(finishKind==.0625||finishKind==.8125){
    cut=pigment;
    tint=complexion;
  }else if(finishKind==.9375){
    // Studio footwear carries the wrap-around print coordinates.
    cut=pigment;
    tint=vec3(0.);
  }
#endif
  if(finishKind==.5)team=tint;
  vec4 j = joints[int(bone)];
  vec2 heading=twist[int(bone)];
  if(finishKind==.125){
    // Pivot around the actual knee, blending angles rather than shrinking
    // the joint by linearly mixing two transformed positions. Spread the
    // fold behind the knee and keep the patella in front of the shin.
    float extent=mix(14.,31.,smoothstep(-2.,10.,-point.x));
    float thigh=smoothstep(-extent,extent,point.y);
    j.w=mix(j.w,joints[int(bone)-1].w,thigh);
    heading*=1.-thigh;
    // Use one continuous fabric coordinate across the seam even when
    // the provoking vertex of the next triangle belongs to the thigh.
    cut.y-=91.;
    if(point.y>0.)part-=1;
  }
  float c=cos(j.w), s=sin(j.w);
  mat3 turn=mat3(c,s,0., -s,c,0., 0.,0.,1.);
  // Axial shoulder and hip rotation plus inward swing of the forearms.
  // Both normals and joint origins follow these rotations.
  vec2 a=cos(heading), b=sin(heading);
  turn=mat3(a.x,0.,-b.x, 0.,1.,0., b.x,0.,a.x)
      *mat3(1.,0.,0., 0.,a.y,b.y, 0.,-b.y,a.y)*turn;
  vec3 p=j.xyz+turn*point;
  if(take==6.&&part==0&&centre>.5){
    // Lift the fabric with the left clavicle instead of showing the
    // underside of the raised sleeve as a second spherical shoulder.
    float raised=smoothstep(.35,1.,twist[25].x);
    p.y+=raised*6.*smoothstep(62.,99.,point.y)*smoothstep(7.,32.,-point.z);
  }
  vec3 N=turn*normal;
  vec3 V=normalize(eye-p);
  float edge=pow(max(0.,1.-abs(dot(N,V))),5.);
  // Keep the moving knee distinct from the white track reflection.
  if(take==5.&&finishKind==.125)edge*=.31+.69*smoothstep(0.,19.,abs(point.y));
  // Keep the rim on the outside of the garment, not at the arm socket.
  if(finishKind==.75)
    edge*=max(smoothstep(-9.,11.,part==6?point.z:-point.z),1.-smoothstep(-52.,-19.,point.y));
  vec3 sun=normalize(vec3(.72,.57,-.44));
  float diff=max(0.,dot(N,sun));
  float gloss=pow(max(0.,dot(N,normalize(V+sun))),16.);
  float bright=max(max(tint.r,tint.g),tint.b);
  float luminous=smoothstep(.94,1.04,bright)*step(.45,bright-min(min(tint.r,tint.g),tint.b));
  float soft=max(0.,dot(N,normalize(vec3(-.2,.37,1.))));
  float catchLight=smoothstep(.43,1.,N.y);
  float silhouette=step(5.5,take);
  vec3 rim=mix(vec3(.16,.71,1.),vec3(1.,.88,.75),diff);
  float diffuse=.40+.40*diff+.27*soft;
  vec3 rgb=tint*(diffuse+.53*luminous);
#ifdef KIT
  textileLight=diffuse;
  if(finishKind==.875){
    // Leave the skylight and specular terms in surface. Add the dye in
    // the fragment shader after projection onto the bent torso.
    rgb=vec3(0.);
    if(centre<.5&&(take<0.||pass==2.))textileLight*=.86;
  }
#endif
  rgb+=vec3(.008,.04,.12)+.20*diff*vec3(.59,.87,1.);
  rgb+=catchLight*vec3(.12,.21,.33)+.45*gloss;
  // Sky bounce and grazing highlights on the glossy visor and jacket.
  vec3 reflected=reflect(-V,N);
  float skyline=1.-smoothstep(.0,.13,abs(reflected.y-.11));
  float visor=step(.01,luminous)*float(int(bone)%14==1);
  rgb+=vec3(.32,.68,.99)*skyline*(.08+visor*.84);
  rgb=mix(rgb,vec3(.005,.03,.095)+tint*(.08+(.20+.25*skyline)*visor),silhouette);
  rgb+=rim*(edge+.24*pow(max(0.,1.-abs(dot(N,V))),2.));
  if(take==6.){
    // Backlit walk. Thin coloured piping and the curved visor pick up the
    // horizon even when the sun is behind the middle runner.
    float graze=pow(max(0.,dot(N,normalize(vec3(-.2,.7,-.64)))),3.);
    if(finishKind==.75&&centre>.5&&part==11){
      float inside=smoothstep(-28.,2.,point.y)*smoothstep(.35,1.,heading.x);
      rgb=mix(rgb,vec3(.042,.095,.16),.78*inside);
      graze*=1.-inside;
    }
    rgb+=vec3(.12,.35,.55)*graze+team*(.21*luminous+.32*visor*skyline);
    rgb+=vec3(.32,.68,.94)*pow(max(0.,1.-abs(dot(N,V))),3.)*smoothstep(.0,.49,N.y+.26);
  }
  if(take==5.){
    // Retain colour on the silver shell in the frontal shot. Rake a cool
    // edge across the shoulders as the camera passes the two coaches.
    float turnLight=pow(max(0.,dot(N,normalize(vec3(-.69,.55,.49)))),3.);
    rgb=rgb*vec3(.69,.75,.84)+rim*.70*turnLight;
    rgb+=visor*vec3(.42,.79,.96)*(.12+skyline);
    if(pass==1.||pass==2.){
      // Contact on the inside of sleeves, at the collar and between
      // the moving thighs. Reuse this runner's existing joint palette.
      int root=(int(bone)/14)*14;
      float shade=0.;
      if(part==0){
        shade=max(shelter(p,N,joints[root+6].xyz,joints[root+7].xyz,16.),
                  shelter(p,N,joints[root+11].xyz,joints[root+12].xyz,16.));
        vec3 chin=joints[root+1].xyz;
        shade=max(shade,shelter(p,N,chin,chin+vec3(3.,22.,0.),18.));
      }else if(part==6||part==7||part==11||part==12){
        shade=shelter(p,N,joints[root].xyz,joints[root+1].xyz,28.);
      }else if(part==3||part==8){
        int opposite=root+(part==3?8:3);
        shade=shelter(p,N,joints[opposite].xyz,joints[opposite+1].xyz,18.);
      }
      rgb*=1.-.20*shade;
    }
    // Let the folded fabric absorb the flare where the glove meets the cuff.
    if(part==7||part==12)rgb*=.62+.38*smoothstep(-54.,-32.,point.y);
  }
  if(finishKind==.25 && take<5.5){
    // Cool sky rim, warm streaks in the twisted fibres.
    float sunward=max(0.,dot(N,normalize(vec3(-.26,.76,-.55))));
    rgb=tint*(.48+.85*diff+.69*sunward)+vec3(.09,.035,.02)*diff;
    if(centre>.5){
      // The creator is lit from a cool skylight. Keep the saved colour
      // under the track sun instead of dyeing every highlight copper.
      rgb=tint*(.42+.69*diff+.5*sunward)*vec3(.86,.95,1.08);
      rgb+=vec3(.44,.40,.48)*pow(sunward,5.)+vec3(.36,.58,.86)*edge;
    }else rgb+=vec3(.68,.4,.19)*pow(sunward,5.)+vec3(.39,.64,.92)*edge;
  }
  // Metal ties and the strands they bind move as a unit.
  if(part==2 && take<5.5 && (finishKind==.25 || finishKind==.3125)){
    float tip=smoothstep(26.,125.,-point.x);
    p.z+=tip*(6.*sin(6.283*cadence[int(bone)/14]+point.x*.036)-3.);
  }
#ifdef STUDIO_HEAD
  // Soft bounce for the ear cartilage and neck. Keep the blue
  // skyline and the glossy rim on the earrings and visor only.
  if(finishKind==.1875||finishKind==.8125){
    float warmth=part==1 ? .94 : 1.;
    float light=.42+.32*diff+.29*soft+.055*edge;
    if(part==0)light*=1.-.24*smoothstep(114.,128.,point.y);
    if(finishKind==.8125){
      float cheek=dot(N,normalize(vec3(.73,.57,.41)));
      light=.39+.22*soft+.39*max(cheek,0.)+.28*diff+.11*smoothstep(0.,13.,point.y);
      light*=1.-.25*smoothstep(.78,.92,cut.y)*smoothstep(.05,.58,-N.y);
    }
    rgb=complexion*vec3(1.07,warmth,warmth*.98)*light;
    // Keep the gold rim on the sun-facing outline and carry the blue
    // of the track across the ears. Avoid specular flecks in eye sockets.
    if(finishKind==.8125){
      float outer=1.-smoothstep(.11,.77,cut.z);
      float key=pow(max(0.,dot(N,normalize(vec3(.85,.47,-.24)))),5.);
      float sky=pow(max(0.,dot(N,normalize(vec3(-.6,.64,.51)))),3.);
      rgb+=vec3(.24,.142,.065)*key*(.48+.52*outer);
      rgb+=vec3(.088,.18,.29)*sky*outer+vec3(.087,.067,.056)*gloss;
      rgb+=mix(vec3(.14,.32,.58),vec3(.52,.34,.15),diff)*edge*outer;
    }
  }else if(finishKind==.0625){
    float jaw=smoothstep(.77,.92,cut.y)*smoothstep(.05,.58,-N.y);
    rgb=mix(rgb,complexion*.56,jaw);
  }
#endif
#ifdef REPLAY
  if(part==0&&point.y<15.){
    rgb=mix(tint*diffuse+.053*catchLight,rgb,.33+.38*smoothstep(8.,15.,point.y));
  }
  if((part==3||part==8)&&finishKind>.4){
    rgb=mix(tint*diffuse+.053*catchLight,rgb,.18+.32*smoothstep(10.,27.,-point.y));
  }
  // The hands, exposed legs and arms keep the chosen complexion through
  // the strong blue rim light on the kit. Shade sleeve and glove contact.
  if(((part==0&&point.y<60.)||part>=3)&&distance(tint,complexion)<.001){
    float light=.4+.56*diff+.23*soft;
    vec3 warm=tint*light*vec3(1.13,1.04,.99);
    warm+=vec3(.089,.066,.056)*catchLight+vec3(.16,.121,.114)*gloss;
    rgb=mix(warm,rgb,.27)+vec3(.23,.22,.23)*edge;
    if(part==6||part==11)rgb*=.76+.24*smoothstep(32.,44.,-point.y);
    if(part==7||part==12)rgb*=.71+.29*smoothstep(-44.,-29.,point.y);
    if(part==3||part==8)rgb*=.82+.18*smoothstep(33.,54.,-cut.y);
  }
#endif
  local=p;
  surface=vec4(rgb,1.);
  if(take<0. || (take==4. && bone>=28. && pass==2.)){
    // Both lenses use one ghost material. A selected rival keeps the
    // colours of their actual kit under the scan and edge light.
    float rimLight=max(0.,1.-abs(dot(N,V)));
    float line=.12*max(0.,sin(p.y*1.12+distanceM*20.));
    vec3 cyan=mix(vec3(.015,.19,.61),vec3(.11,.84,1.),diff*.6+soft*.33+line);
    if(rivalKit.a>.5){
      team=rivalKit.rgb;
      complexion=rivalSkin;
      vec3 outline=mix(vec3(.21,.89,1.),team,.54);
      surface=vec4(rgb*.86+tint*.16+cyan*(.075+line)
        +outline*(.55*rimLight*rimLight+.17*skyline),1.);
    }else{
      surface=vec4(cyan+vec3(.31,.41,.42)*tint+vec3(.89,1.,1.)*pow(rimLight,1.8),1.);
    }
  }
  if(pass==1.){
    p.y=-p.y;
    surface=vec4(rgb,.53*(1.-smoothstep(0.,177.,local.y)));
  }
  if(pass==3.){
    // Curved luminous wakes in lane space, passing the camera on both sides.
    float u=point.x;
    float wave=normal.x+u*3.4-distanceM*.0012;
    p=j.xyz+vec3(-u*670.,(sin(wave)*89.-21.)*u+point.y*normal.y,
                 point.z*(39.+u*54.)+37.*sin(wave*1.3)*u);
    surface=vec4(mix(tint,vec3(1.),1.-smoothstep(.0,.21,abs(point.y))),(1.-u)*(1.-abs(point.y)));
  }
  if(pass==4.){
    // Parametric splashes of water kicked up from the wet asphalt.
    // Each plume is emitted by one shoe. Its origin stays on the track
    // while the camera travels, then gravity returns droplets to the road.
    float phase=cadence[int(bone)/14];
    float age=fract(phase-step(.5,point.x)*.5-.04-fract(point.x*2.)*.085);
    float side=point.x<.5?1.:-1.;
    p=vec3(j.x+24.-age*676.,max(0.,age*(.57-age)*point.z*2.5),
           j.z+side*13.+age*146.*point.y);
    if(take==5.){
      // Wider spray on the wet painted stripe, driven by the very same
      // footfall phases as the reflection, not a second animation clock.
      float impact=smoothstep(710.,845.,distanceM);
      p.y*=1.+.84*impact;
      p.z+=age*183.*point.y*impact;
    }
    surface=vec4(.78,.97,1.,.99*(1.-smoothstep(.09,.54,age)));
    p+=normal*vec3(1.+age*9.,1.8,1.4);
  }
  if(pass==5.){
    // Finish tape. Stretch around the lead shoulder, then release the two
    // halves under tension. The posts remain fixed at the outside lanes.
    float d=915.-distanceM;
    float pull=clamp(62.-d,0.,54.);
    float snap=clamp((8.-d)/146.,0.,1.);
    float freeEnd=1.-abs(point.z)/283.;
    float wave=sin(point.z*.041+snap*6.)*freeEnd;
    float bow=pull*pow(max(0.,freeEnd),4.)+wave*6.;
    p=vec3(d+bow+point.y*.67+snap*wave*97.,
           232.+point.y*.52+freeEnd*(snap*normal.z*99.-10.)+snap*wave*28.,
           point.z+snap*freeEnd*normal.z*270.);
    if(take==5.){
      // Draped across the dipped chest, with taut ends fastened at the rails.
      float stretch=clamp(77.-d,0.,65.);
      float tear=clamp((12.-d)/102.,0.,1.);
      float curl=sin(point.z*.032+tear*5.)*freeEnd;
      float flap=tear*freeEnd;
      // The loose ends carry forward briefly as the runner opens his arms.
      p=vec3(d+stretch*pow(freeEnd,3.)+point.y*.28+flap*86.+curl*(3.+flap*19.),
             242.+point.y*.43+curl*(4.+flap*17.)+flap*(normal.z*28.-45.),
             point.z+flap*normal.z*125.);
      surface=vec4(vec3(.88+.21*curl+.006*point.y),smoothstep(-146.,-85.,d));
    }else{
      surface=vec4(vec3(.86+.15*wave+.006*point.y),.85*(1.-snap*snap));
    }
  }
  if(pass==6.){
    // Near timing rails. Longitudinal UVs follow the moving course.
    p=point;
    local=point;
    surface=vec4(tint,1.);
    // The timing gate shares the rail batch and the tape's world origin.
    if(normal.x>.5){
      p.x+=915.-distanceM;
      local=normal.yzx;
    }else local.z=0.;
  }
  vec3 view=camera*(p-eye);
  gl_Position=vec4(view.xy*focal,view.z-14.,view.z);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 cut;
in vec3 team;
in vec3 complexion;
flat in float finishKind;
in float centre;
flat in highp int part;
in vec3 local;
in vec4 surface;
#ifdef KIT
in float textileLight;
uniform highp sampler2DArray jerseys;
#endif
uniform float pass;
uniform float take;
uniform float distanceM;
uniform vec4 joints[42];
uniform vec4 rivalKit;
uniform bool finishCamera;
out vec4 pixel;
// The front dolly shows the torso and face at close range. Patterns live in
// joint coordinates so they follow the chest dip without a texture upload.
#ifdef REPLAY
float emblem(vec2 q,float aa){
    q.x-=q.y*.34;
    float cap=max(abs(q.y-4.)-1.18,abs(q.x)-8.);
    float stem=max(abs(q.x+5.)-1.85,abs(q.y)-5.);
    float loop=max(abs(q.x-6.-q.y*.38)-2.,abs(q.y-2.)-2.8);
    float bar=max(abs(q.y+.25)-1.26,abs(q.x-1.5)-5.2);
    float leg=max(abs(q.x+.87*q.y-.85)-1.91,abs(q.y+2.5)-2.35);
    float logo=min(min(cap,stem),min(loop,min(bar,leg)));
    return 1.-smoothstep(-aa,aa,logo);
}
#endif
vec3 details(vec3 c){
  float x=cut.x,y=cut.y,z=cut.z,w=abs(z);
  vec3 ice=vec3(.87,.97,1.),navy=vec3(.016,.039,.096);
  float aa=clamp(fwidth(y)*.63,.32,1.9);
#ifdef KIT
#ifdef STUDIO_HEAD
  if(finishKind==.1875)return c;
#ifdef STUDIO_SHOES
  // The upper three quarters of the Studio shoe layer already carry
  // the selected lower garment. Wrap in knee space so the two sides of
  // a bent leg always sample the same continuous print.
  bool shortsPanel=finishKind==.4375||finishKind==.5625||finishKind==.6875;
  bool legPanel=false;
#ifdef LONG_LEGS
  legPanel=finishKind==.125;
#endif
#ifdef CAPRI
  legPanel=legPanel&&y>=-123.;
#endif
  if(shortsPanel||legPanel){
    float depth=finishKind==.4375?39.:finishKind==.5625?53.:finishKind==.6875?67.:158.;
#ifdef CAPRI
    depth=123.;
#endif
    float outer=(part==3||part==4)?z:-z;
    float angle=atan(outer,abs(x)+abs(outer)<.0001?.001:x)/6.2831853;
    // Studio keeps the outside stripe off the inner face of loose cuts.
#ifdef LOOSE_LEGS
    angle=max(-.083,angle);
#endif
    float v=clamp(-y/depth,.01,.99);
    vec2 uv=vec2(.5+angle,.75*v);
    vec3 dye=textureLod(jerseys,vec3(uv,2.),.35).rgb;
    return c+textileLight*dye;
  }
  if(part==5||part==10){
    if(finishKind!=.9375)return c;
    vec2 uv=vec2(0.,.75)+clamp(cut.xy,.014,.986)*vec2(1.,.25);
    return c+textileLight*textureLod(jerseys,vec3(uv,2.),.35).rgb;
  }
#endif
  if(part==1||part==2){
    if(finishKind==.0625||finishKind==.8125){
      vec3 skin=textureLod(jerseys,vec3(clamp(cut.xy,.004,.996),1.),.35).rgb;
      vec3 luma=vec3(.3,.6,.1);
      float light=clamp(dot(c,luma)/max(.08,dot(complexion,luma)),.62,1.28);
      vec3 sky=max(vec3(0.),c-light*complexion);
      vec3 portrait=skin*light*vec3(1.06,1.,.96)+.28*sky;
      if(finishKind==.8125){
        // The moving orbital rims shade the texture twice. Bounce track
        // light into the eyes while retaining the jaw and temple shadows.
        vec2 eye=vec2(abs(cut.x-.5)-.121,cut.y-.492);
        float orbit=1.-smoothstep(.3,1.,length(eye*vec2(10.,19.)));
        vec3 bounce=skin*vec3(1.04,.99,.96);
        portrait=mix(portrait,bounce,.11+.51*orbit);
        float iris=length(eye*vec2(1.,1.45));
        portrait+=vec3(.34,.41,.54)*(1.-smoothstep(.003,.012,iris));
        return mix(c,portrait,cut.z);
      }
      return portrait*(.63+.37*smoothstep(.16,.69,cut.z));
    }
    // The Studio lenses, rims and accessories are already modelled.
    if(finishKind==.5||finishKind==.625){
      float gleam=1.-smoothstep(.16,2.4,abs(abs(z)-10.+.59*(y-24.)));
      vec3 dye=finishKind==.5?team:navy;
      return mix(c,dye,.42)+ice*.50*gleam;
    }
    return c;
  }
#else
  if(finishKind==.0625){
    // Only the enlarged replay has a portrait layer. Keep atlas landmarks
    // fixed in head space as the runner leans and the camera swings behind.
    float forward=x-clamp(12.-1.25*y,0.,13.);
    if(forward<=0.)return c;
    float u=atan(-z,forward)/6.2831853;
    float v=clamp((54.5-y)/60.,0.,1.);
    float offset=min(abs(u)*2.,.375+max(0.,abs(u)-.1875)*.4);
    vec3 paint=textureLod(jerseys,vec3(.5+sign(u)*offset,v,1.),.35).rgb;
    // Preserve the rim and the varying sunlight from the joint normals.
    // Estimate illumination from luminance. Dividing by the three skin
    // channels separately exaggerates blue reflections on deep tones.
    vec3 luma=vec3(.3,.6,.1);
    float diffuse=clamp(dot(c,luma)/max(.08,dot(complexion,luma)),.62,1.32);
    vec3 reflection=max(vec3(0.),c-complexion*diffuse);
    vec3 portrait=paint*diffuse*vec3(1.08,1.,.94)+.34*reflection;
    return mix(c,portrait,smoothstep(0.,9.,forward));
  }
#endif
#endif
#ifdef REPLAY
  if(part==0&&finishKind!=.875&&y<119.)return c;
#endif
  if(part==1&&finishKind==.375){
    float seam=1.-smoothstep(.2,1.25,abs(y-34.7));
    return mix(team*(.59+.36*smoothstep(-12.,15.,x)),ice,.39*seam);
  }
  if(part==1&&finishKind==.625){
    // Separate the two dark lenses with a narrow bridge and coloured frame.
    if(x<10.)return mix(navy,team,.8*(1.-smoothstep(.6,2.,abs(y-27.))));
    if(w<2.8||y>29.5||y<21.8+.016*w*w)return mix(team,ice,.13);
    float glint=1.-smoothstep(.1,2.1,abs(w-10.+.67*(y-24.)));
    return navy+.43*team*smoothstep(21.,30.,y)+ice*.62*glint;
  }
  if(part==1&&finishKind==.5&&x<=10.){
    float arm=smoothstep(.35,2.,abs(y-27.+.23*x));
    return mix(team,navy,.16+.79*arm);
  }
  if(part==1&&x>10.&&finishKind!=.25){
    if(finishKind==.5){
      if(y<19.7+.033*w*w*.38||y>32.2+.22*w)return navy;
      float horizon=26.4+1.6*sin(z*.14);
      vec3 lens=mix(navy,team,.4+.5*smoothstep(18.,34.,y));
      lens*=.54+.46*smoothstep(horizon-2.,horizon+.5,y);
      lens+=ice*.68*(1.-smoothstep(.15,1.6,abs(y-horizon)));
      lens+=vec3(.62,.85,1.)*.85*(1.-smoothstep(.1,2.4,abs(z+6.-(y-22.)*.61)));
      return mix(lens,c,.19);
    }
    if(y<34.){
      // A warm bounce from the lane, a softer cheek plane below the glass.
      c=mix(c,complexion*(.54+.37*smoothstep(9.,19.,x)),.7);
      c*=.81+.19*smoothstep(1.,6.,abs(19.-y));
      c+=vec3(.12,.059,.013)*smoothstep(14.,21.,x);
      // Hold the effort through contact. The lead opens into a shout
      // during the cut to the illustrated celebration, the rivals run on.
      float jubilation=centre*smoothstep(910.,994.,distanceM);
      float mouth=y-(9.5+mix(-.009,.024,jubilation)*w*w);
      float halfWidth=5.1+2.4*jubilation;
      float aperture=.55+2.1*jubilation;
      float outline=length(vec2(w/halfWidth,mouth/aperture));
      c=mix(c,vec3(.17,.032,.039),1.-smoothstep(.76,1.34,outline));
      float tooth=length(vec2(w/(.88*halfWidth),(mouth-.94)/.96));
      c=mix(c,vec3(1.,.88,.74),jubilation*(1.-smoothstep(.63,1.2,tooth)));
      float nasal=length(vec2((w-2.)*.43,(y-14.9)*.74));
      c*=.77+.23*smoothstep(.22,1.,nasal);
      float brow=abs(y-29.-w*.23);
      float gaze=abs(y-24.-w*.16);
      float eye=smoothstep(2.,5.,w)*(1.-smoothstep(10.,13.,w));
      c=mix(c,navy,(1.-smoothstep(.63,1.84,brow))*eye);
      c=mix(c,ice,eye*(1.-smoothstep(.45,1.95,gaze)));
      c=mix(c,navy,(1.-smoothstep(.8,2.35,length(vec2(w-7.,gaze)))));
    }
  }else if(part==0&&y>=119.&&w<15.){
    c=mix(c,complexion*.66,.74);
  }else if(part==0&&x>4.&&y>20.&&y<111.){
    // Contrasting shoulder inserts, piping, elastic seams and zip.
    float flank=w-.18*(y-36.);
    float panel=abs(flank-17.5);
    float seam=y-49.-.53*w;
    float fold=sin(y*.43-w*.23)*.5+.5;
    float crease=abs(y-34.-.31*w);
    c+=ice*(1.-smoothstep(.4,2.,crease))*.24;
    c*=.82+.18*fold;
    c=mix(c,navy,.76*smoothstep(12.,17.,flank));
    c=mix(c,team,.78*(1.-smoothstep(1.,3.,panel)));
    c=mix(c,navy,.85*(1.-smoothstep(6.,9.,abs(seam))));
    c=mix(c,team,.93*(1.-smoothstep(1.,3.,abs(seam+2.))));
    c+=ice*.83*(1.-smoothstep(0.,2.1,abs(seam-4.)));
    float hood=y-95.-.71*w;
    c=mix(c,navy,smoothstep(-1.,1.,hood));
    if(centre>.5){
      c=mix(c,navy,1.-smoothstep(1.,2.,w));
      c+=ice*.78*(1.-smoothstep(.25,1.2,w));
    }
    // RUNNIT's slanted R on the chest.
    vec2 p=vec2(z-(centre>.5?12.:0.),y-80.)/(centre>.5?.77:1.);
    p.x-=p.y*.35;
    float top=max(abs(p.y-6.)-2.,abs(p.x)-12.);
    float stem=max(abs(p.x+8.)-2.,abs(p.y)-7.);
    float loop=max(abs(p.x-9.-p.y*.45)-2.5,abs(p.y-2.)-4.);
    float crossbar=max(abs(p.y)-1.9,abs(p.x-2.)-7.);
    float kick=max(abs(p.x+1.18*p.y-1.)-2.7,abs(p.y+4.)-3.5);
    float d=min(min(top,stem),min(loop,min(crossbar,kick)));
    c=mix(c,navy,1.-smoothstep(0.,aa,d-1.6));
    c=mix(c,ice,1.-smoothstep(-aa,aa,d));
  }else if(finishKind==.75){
    float outwards=part==6?z:-z;
    float seam=y+.39*outwards;
    float shoulder=smoothstep(-10.,5.,outwards);
    c=mix(c,ice,shoulder*.81*(1.-smoothstep(.0,1.8,abs(seam+9.))));
    c=mix(c,team,shoulder*.84*(1.-smoothstep(.2,2.4,abs(seam+12.))));
#ifdef REPLAY
    // The two shoulder transfers face outwards with readable lettering
    // whichever arm is leading. Keep the outer seam below the emblem.
    vec2 q=vec2(part==6?x:-x,y+2.);
    float coverage=emblem(q,aa);
    c=mix(c,ice,coverage*smoothstep(5.,12.,outwards));
#endif
  }else if(part==3||part==8){
#ifdef REPLAY
    if(finishKind==.125)return c;
    if(finishKind==.4375||finishKind==.5625||finishKind==.6875){
      bool split=finishKind==.4375,basket=finishKind==.6875;
      float outer=part==3?z:-z;
      float depth=split?39.:basket?67.:53.;
      float v=clamp(-y/depth,0.,1.);
      float r=clamp(outer/max(1.,length(cut.xz)),0.,1.);
      float end=depth+y-(split?7.2:1.1)*pow(r,8.)-x*.067;
      float side=smoothstep(4.,13.,outer)*smoothstep(0.,8.,-y);
      float panel=x-mix(-4.,10.,v);
      float stripe=split?abs(panel)-4.:basket?abs(abs(x)-4.)-1.3:abs(panel+3.*sin(v*8.))-5.;
      float tape=1.-smoothstep(-aa,aa,stripe);
      float white=split?1.-smoothstep(.35,2.,abs(panel+6.)):basket?1.-smoothstep(5.,7.,end):1.-smoothstep(.55,2.25,abs(panel+7.));
      c=mix(c,team,.85*tape*side);
      c=mix(c,ice,(basket?.92:.76*side)*white);
      c=mix(c,team,.77*(1.-smoothstep(1.1,2.7,end)));
      c+=ice*.17*(1.-smoothstep(.27,1.75,abs(end-2.6)));
      float print=smoothstep(8.,15.,x)*emblem(vec2(-z,y+.58*depth)*1.5,aa);
#ifdef LIGHT_KIT
      return mix(c,navy,print);
#else
      return mix(c,ice,print);
#endif
    }
#endif
    float side=smoothstep(8.,14.,w);
    if(y> -45.)c=mix(c,team,.8*side*(1.-smoothstep(1.,3.,abs(z-(part==3?1.:-1.)*(11.-y*.11)))));
    if(y< -51.)c*=.73+.27*smoothstep(54.,63.,-y);
  }else if(part==5||part==10){
    float lace=abs(fract(x*.19+z*.035)-.5);
    float tongue=step(7.,x)*step(x,32.)*step(-4.,y)*step(w,6.);
    c=mix(c,navy,(1.-smoothstep(.08,.27,lace))*tongue);
    c=mix(c,team,.85*(1.-smoothstep(.39,1.7,abs(y+6.+.15*x)))*step(7.,w));
  }
  return c;
}
float shadow(vec2 v){return 1.-smoothstep(.0,1.,length(v*vec2(.006,.021)));}
void main(){
  if(pass==6. && local.z>.5){
    float u=local.x, v=local.y;
    float rim=abs(v);
    vec3 rgb=vec3(.012,.068,.19)+vec3(.065,.24,.41)*smoothstep(-.5,1.,v);
    if(local.z<1.5){
      float pattern=sin(u*.114)*sin(v*3.14159);
      float aa=max(.012,fwidth(pattern)*.53);
      float side=smoothstep(133.,139.,abs(u-9.*v));
      rgb=mix(rgb,mix(vec3(.015,.055,.16),vec3(.81,.95,1.),smoothstep(-aa,aa,pattern)),side);
      rgb=mix(rgb,vec3(.25,.68,.94),smoothstep(.84,.9,rim));
      rgb=mix(rgb,vec3(.80,.97,1.),smoothstep(.94,.99,rim));
      rgb+=vec3(.23,.45,.58)*smoothstep(.24,.89,v);
      rgb+=vec3(.69,.98,.08)*(1.-smoothstep(3.,7.,abs(abs(u-9.*v)-125.)));
    }else if(local.z<2.5){
      rgb=mix(vec3(.64,.83,1.),vec3(1.),smoothstep(-.36,.06,v));
      rgb+=vec3(.29,.26,.18)*smoothstep(.2,.48,-v);
    }else{
      rgb=mix(vec3(.02,.14,.29),vec3(.17,.55,.78),u);
      rgb+=vec3(.51,.91,1.)*smoothstep(.7,.93,abs(u));
      rgb+=vec3(.71,.95,.05)*step(.67,fract(v*7.-abs(u)*.21));
    }
    float sheen=1.-smoothstep(.0,59.,abs(u-2.8*(distanceM-878.)-15.*v));
    pixel=vec4(rgb+vec3(.27,.44,.55)*sheen,smoothstep(596.,708.,distanceM)*(1.-smoothstep(994.,1052.,distanceM)));
  }else if(pass==6.){
    float x=local.x+distanceM;
    float v=local.y/84.;
    float post=fract(x/278.)-.5;
    float frame=1.-smoothstep(.01,.028,abs(post));
    float led=step(.59,fract((x+abs(local.y-42.))*.012));
    float panel=smoothstep(.04,.18,v)*(1.-smoothstep(.76,.97,v));
    vec3 glass=mix(vec3(.026,.13,.32),vec3(.04,.32,.49),v);
    vec3 trim=mix(vec3(.25,.94,1.),vec3(.76,1.,.04),step(.5,fract(x/833.)));
    vec3 rgb=mix(trim,glass,panel)+led*panel*trim*.58+frame*.3;
    if(finishCamera){
      float support=1.-smoothstep(.045,.054,abs(post));
      vec3 alloy=mix(vec3(.016,.09,.22),vec3(.39,.68,.85),smoothstep(.002,.047,post));
      rgb=mix(rgb,alloy,support)+frame*vec3(.27,.75,.93);
      rgb+=vec3(.57,.84,1.)*support*smoothstep(.78,.89,v);
    }
    pixel=vec4(rgb,1.-smoothstep(600.,1350.,abs(local.x)));
  }else if(pass==0.){
    // Asphalt, lane separators and reflecting strips in world space.
    vec2 t=local.xz;
    float lane=abs(fract(t.y/172.)-.5);
    float m=t.x+distanceM;
    float grit=fract(sin(dot(floor(vec2(m*.11,t.y*.8)),vec2(37.47,33.2)))*389.1);
    float light=sin(t.y*.07+sin(t.y*.033)*2.1)*.5+.5;
    float marker=step(.99,fract(m/645.))*step(lane,.019);
    vec3 rgb=mix(vec3(.016,.14,.35),vec3(.0,.59,.9),light*.61+grit*.16);
    rgb+=vec3(.2,.53,.74)*smoothstep(.7,1.,light)*.4;
    rgb+=vec3(.8,1.,1.)*(1.-smoothstep(.009,.014,lane))+marker;
    // Racing chevrons, outer timing lights, and the finish marking at a
    // fixed world-space coordinate. The moving camera determines perspective.
    float track=abs(t.y);
    float curb=step(261.,track);
    float arrow=fract((m+abs(track-310.)*.78)/134.);
    rgb=mix(rgb,mix(vec3(.025,.18,.54),vec3(.52,1.,.15),
      step(.58,arrow)*step(track,362.)*step(270.,track)),curb*.88);
    rgb+=vec3(.24,.95,1.)*(1.-smoothstep(2.,6.,abs(track-366.)));
    float seam=m-915.;
    if (finishCamera && track>375.) {
      // The crane sees past the timing rails. Extend the venue over the
      // existing ground plane, keeping the run-off and line in world space.
      float edge=track-375.;
      float slab=fract((m+floor(edge/109.)*86.)/244.);
      float join=step(.974,slab)+step(.972,fract(edge/109.));
      vec3 apron=mix(vec3(.015,.083,.21),vec3(.06,.32,.54),.24*grit+.29*light+.28*slab);
      apron*=1.-.21*join;
      float paint=1.-smoothstep(3.,6.,abs(edge-93.));
      // Each illuminated joint on the glass barrier leaves one streak
      // on the wet paving, locked to the same 278-unit panel pitch.
      float post=abs(fract(m/278.)-.5);
      float streak=(1.-smoothstep(.008,.11,post))*(1.-smoothstep(20.,245.,edge));
      apron+=vec3(.15,.64,.78)*paint+vec3(.14,.46,.56)*(1.-smoothstep(0.,54.,edge));
      apron+=vec3(.34,.75,.94)*streak*(.38+.48*grit);
      rgb=apron;
    }else if ((take==5. || take==4.) && abs(seam)<51.) {
      float square=mod(floor(t.y/25.)+floor(seam/25.),2.);
      rgb=mix(vec3(.025,.08,.23),vec3(.39,.66,.97),square);
      rgb=mix(rgb,vec3(.87,.98,1.),step(44.,abs(seam)));
    }
    float shade=shadow(t-joints[0].xz)+shadow(t-joints[14].xz)+shadow(t-joints[28].xz);
    // Strong contact darkening is local to the planted foot. The airborne
    // shoe contributes only a soft shadow.
    float contact=0.;
    for(int i=0;i<3;i++){
      for(int foot=0;foot<2;foot++){
        vec3 sole=joints[i*14+5+5*foot].xyz;
        contact+=shadow((t-sole.xz-vec2(12.,0.))*vec2(3.2,2.1))
          *(1.-smoothstep(18.,68.,sole.y));
      }
    }
    rgb*=max(.08,1.-.60*shade-.66*contact);
    rgb+=vec3(.38,.66,.85)*pow(grit,8.)*pow(light,5.)*.46;
    float horizon=smoothstep(1030.,2370.,-t.x);
    // Keep the entire stretch between the runners visible in the demo.
    float extent=take==4.?joints[28].x:0.;
    float fade=length(t-vec2(clamp(t.x,min(0.,extent),max(0.,extent)),0.));
    if(finishCamera){
      float air=smoothstep(530.,1850.,fade);
      pixel=vec4(mix(rgb,vec3(.45,.79,.99),air*.86),1.-smoothstep(960.,2120.,fade));
    }else pixel=take==5.?vec4(mix(rgb,vec3(.62,.87,1.),horizon),1.-horizon):
      vec4(mix(rgb,vec3(.86,.99,1.),smoothstep(210.,1100.,fade)),
                1.-smoothstep(590.,1060.,fade));
  }else{
    pixel=surface;
#ifdef KIT
    if(finishKind==.875){
      // Front faces down the lane (+X). Sampling by angle in bind space
      // wraps the back graphic without interpolating across the spine.
      vec2 uv=vec2(.5+atan(-cut.z*.68,cut.x)/6.2831853,clamp((113.-cut.y)/PRINT_LENGTH,0.,1.));
      float lod=clamp(-log2(gl_FragCoord.w*560.),0.,5.);
      vec3 dye=textureLod(jerseys,vec3(uv,1.-centre),lod).rgb;
      pixel.rgb+=textileLight*dye;
    }
#endif
    if(pass==5.){
      // Both rows ride the fabric. Filter the woven squares in screen space.
      float square=sin(cut.z*.374);
      float aa=max(.01,fwidth(square)*.55), seam=max(.01,fwidth(cut.y)*.55);
      float row=smoothstep(-seam,seam,cut.y);
      float tile=mix(1.-row,row,smoothstep(-aa,aa,square));
      vec3 silk=mix(vec3(.012,.098,.26),vec3(.86,.97,1.),tile);
      silk=mix(silk,vec3(.76,1.,.06),smoothstep(15.-seam,15.+seam,abs(cut.y)));
      pixel.rgb=silk*surface.r+vec3(.09,.17,.23)*pow(max(0.,surface.r-.32),4.);
    }
    // Both saved outfits use the same head materials. The anonymous
    // ghost keeps its scan effect, including on the face.
    bool head=part==1&&(cut.x>10.||finishKind>=.375);
    // Replay uses the close-up lighting, but the film's generic zip and
    // chest mark must not replace the Creator print sampled above.
    if(pass==2. && finishKind!=.875 && (take==5. || (head&&((take==4.&&centre>.5)||(rivalKit.a>.5&&centre<.5)))))
      pixel.rgb=details(surface.rgb);
  }
}`;

const rad = Math.PI/180;
type Vector = [number,number,number];
type Ring = [y:number, length:number, width:number, forward?:number, across?:number];
const unit = (v:Vector) => {const n = Math.hypot(...v)||1;return v.map(x=>x/n) as Vector};
const cross = (a:Vector,b:Vector):Vector => [
  a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0],
];
const add = (a:Vector,b:Vector,k:number)=>a.map((x,i)=>x+k*b[i]) as Vector;
const pigment=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);

// The cropped hoodie still shows the entire print down to the ribbed hem.
// Keep the WebGL and offline glTF mapping on the same bind-space range.
export function replayPrintLength(look:Look){
  return look.model===1&&look.top===3?61:101;
}

// Sweep tailored cross-sections around each segment. Keep the runner's kit
// and player palette separate from the coaches' fixed uniforms. Bone space
// is in the existing introPose units, Y up, X down the lane.
export function introKit(userLook:Look,ghost:boolean,opponent?:Look,replay=false,printed=ghost||replay,head?:ReplayHead,shoes?:ReplayShoes,stageOnly=false) {
  const vertices:number[]=[], indices:number[]=[];
  function form(bone:number,color:string,...rings:Ring[]){
    sweep(12,bone,color,rings);
  }
  // Fingertips are only a few pixels wide, even in the closest shot.
  function finger(bone:number,color:string,...rings:Ring[]){
    sweep(8,bone,color,rings);
  }
  function sweep(sides:number,bone:number,color:string,rings:Ring[]){
    const tint=pigment(color);
    rings.forEach(([y,x,z,dx=0,dz=0],r)=>{
      const [y0,x0,z0,ax=0,az=0]=rings[Math.max(0,r-1)];
      const [y1,x1,z1,bx=0,bz=0]=rings[Math.min(r+1,rings.length-1)];
      // Cross the tangent around this ellipse with the seam that runs
      // between its neighbours. Rounded caps borrow the adjacent radius.
      const rx=x||x1||x0||1, rz=z||z1||z0||1;
      const dy=y1-y0;
      const start=vertices.length/10;
      for(let i=0;i<sides;i++){
        const c=Math.cos(i*2*Math.PI/sides),s=Math.sin(i*2*Math.PI/sides);
        const nx=c*rz, nz=s*rx;
        const ny=-nx*(c*(x1-x0)+bx-ax)-nz*(s*(z1-z0)+bz-az);
        vertices.push(c*x+dx,y,s*z+dz,...unit([nx*dy,ny,nz*dy]),...tint,bone);
        if(!r)continue;
        const a=start+i,b=start+(i+1)%sides;
        indices.push(a,b,a-sides,b,b-sides,a-sides);
      }
    });
  }
  // The running shorts move with the same thigh as the skin. Each
  // section closes back into the seat at the top. Lift just the outer
  // seam of the split cut while keeping the inseam below the quadriceps.
  function shorts(leg:number,side:number,look:Look,scale:number,cloth:string){
    const split=look.legs===3,basket=look.legs===6;
    const hem=split?-39:basket?-67:-53;
    const tag=split?.4375:basket?.6875:.5625;
    const width=(basket?18.6:split?16.8:18.4)*scale;
    const depth=width+2.4;
    const rows:Ring[]=[
      [hem+2,depth-4,width-3],[hem,depth-.4,width-.5],[hem+.7,depth+.2,width+.1],
      [hem+2.4,depth+.1,width],[hem+4,depth-.3,width-.4],[hem+9,depth,width,-1],
      [hem*.63,20.1*scale,18.2*scale,-1.4],[hem*.42,20.9*scale,18.4*scale,-1.9],
      [-11,20.9,19.1,-2],[-6,20.1,18.7,-2],[0,18.5,17.6,-2],
      [5,16.8,16,-1.5],[10,11,11,-1.5],[14,6,6,-1],[15,0,0]];
    const sides=24, start=vertices.length;
    sweep(sides,leg+tag,cloth,rows);
    for(let k=0;k<rows.length-1;k++)for(let j=0;j<sides;j++){
      const p=start+10*(k*sides+j),a=2*Math.PI*j/sides;
      const outer=Math.sin(a)*side,front=Math.cos(a);
      const drop=Math.max(0,rows[k][0]/hem);
      const ripple=drop*(.49*Math.sin(7*a+.32*k)+.27*Math.cos(4*a-.68*k));
      vertices[p]+=ripple*front;
      vertices[p+1]+=drop**3*((split?7.2:1.1)*Math.max(0,outer)**8+front*1.4);
      vertices[p+2]+=ripple*Math.sin(a);
    }
  }
  // A tapered lock follows a cubic in head space. Use the same joint and
  // index buffer as the skull. The quarter index selects the fibre finish.
  function lock(bone:number,colour:string,a:Vector,b:Vector,c:Vector,d:Vector,width:number,braid=false){
    const tint=pigment(colour);
    const slices=braid?22:7, ring=7;
    for(let k=0;k<=slices;k++){
      const t=k/slices,v=1-t;
      const center=a.map((x,i)=>v*v*v*x+3*v*v*t*b[i]+3*v*t*t*c[i]+t*t*t*d[i]) as Vector;
      const axis=unit(a.map((x,i)=>v*v*(b[i]-x)+2*v*t*(c[i]-b[i])+t*t*(d[i]-c[i])) as Vector);
      const side=unit(cross(axis,[0,0,1])),up=cross(side,axis);
      const radius=width*(braid?1-.94*t**7:(1+.37*Math.sin(t*Math.PI))*(1-t*t));
      const start=vertices.length/10;
      for(let j=0;j<ring;j++){
        const angle=j*2*Math.PI/ring;
        const weave=braid?Math.sin(angle*3-k*1.94):0;
        const normal=add(add([0,0,0],side,Math.cos(angle)),up,Math.sin(angle));
        const point=add(center,normal,radius*(1+.23*weave));
        vertices.push(...point,...unit(add(normal,axis,.34*t+.44*weave)),...tint,bone+.25);
        if(k){
          const l=start+j,r=start+(j+1)%ring;
          indices.push(l,r,l-ring,r,r-ring,l-ring);
        }
      }
    }
  }
  const dark='#10172e',white='#eafaff';
  // The gold rim must have a real opening when the runner turns away.
  // Tilt it out from the jaw and keep the attachment under the earlobe.
  function hoop(head:number, side:number, radius:number){
    const gold=pigment('#ffbd30'),base=vertices.length/10;
    const steps=16,tube=6;
    for(let i=0;i<steps;i++){
      const a=i*2*Math.PI/steps, sin=Math.sin(a),cos=Math.cos(a);
      for(let j=0;j<tube;j++){
        const angle=j*2*Math.PI/tube,radial=Math.cos(angle),depth=Math.sin(angle);
        const nx=.8*sin*radial-.6*depth,ny=cos*radial,nz=.6*sin*radial+.8*depth;
        vertices.push(1+.8*radius*sin+nx,15-radius+radius*cos+ny,side*(20+.6*radius*sin+nz),
          nx,ny,side*nz,...gold,head);
        const l=base+i*tube,r=base+(i+1)%steps*tube,k=(j+1)%tube;
        indices.push(l+j,r+j,l+k,l+k,r+j,r+k);
      }
    }
  }
  // Each runner is one contiguous range. First-person selects a range
  // from the same buffer, without rebuilding the kit or moving the athlete.
  let opponentStart=0;
  const detailed=replay&&printed?head:undefined;
  const footwear=detailed?shoes:undefined;
  // Live cameras get the track only. The legacy body builder remains for
  // historical mesh exports, never for a draw in the running app.
  const first=stageOnly||ghost||replay?1:0;
  const lanes=stageOnly&&!ghost?2:3;
  for(let n=first;!stageOnly&&n<(replay?2:3);n++){
    if(n===2)opponentStart=indices.length;
    const rival=n===2&&!!opponent;
    const look=rival?opponent:userLook;
    const player=n===1||rival,zoe=n===2&&!rival;
    const braids=!ghost&&(zoe||player&&look.hair===5);
    const skin=player?choices.skin[look.skin]:zoe?'#b86536':'#d68446';
    const trim=player?choices.accent[look.accent]:zoe?'#ff17cb':'#00ecff';
    const cloth=player?choices.fabric[look.fabric]:dark;
    // The guest wears the same silver jacket as the stills. Saved kit colours take precedence.
    const jersey=(ghost||replay)&&printed&&player;
    // The enlarged replay keeps the selected sleeves and hood even if
    // the small garment texture could not be allocated.
    const tailored=jersey||replay;
    const shell=!ghost&&!replay&&n===1&&Object.keys(initialLook).every(key=>look[key as keyof Look]===initialLook[key as keyof Look])?'#adcae7':cloth;
    const hair=player?choices.tint[look.tint]:zoe&&!ghost?'#361b1a':'#23141f';
    const singlet=player&&(look.top===1||tailored&&(look.top===4||look.top===8));
    const longSleeves=player&&(tailored?[0,5,6]:[0,3,4,5]).includes(look.top);
    const hood=tailored?[0,3,4].includes(look.top):!singlet;
    const sleeve=tailored?(look.top===0||look.top===5?'#edfaff':look.top===6?'#061228':cloth):shell;
    const slim=zoe||player&&look.model===1;
    const w=zoe?.86:player?[.93,1,1.08][look.build]*(slim?.88:1):1;
    const b=14*n;
    // Pelvis, waist, rib cage, collar and rolled hood.
    const fitted=replay&&(look.legs===5||look.legs===7);
    const loose=replay&&(look.legs===2||look.legs===4);
    const capri=replay&&look.legs===7;
    if(ghost)form(b,rival?cloth:dark,[-24,0,0],[-13,23,31],[4,25,34],[26,19,29]);
    else if(replay)sweep(24,b,fitted?dark:cloth,[[-13,1,2,-3],[-10,11,20,-4],[-6,18,28,-3],
      [-1,20,32,-1],[5,22,34,-1],[13,24.5,34],[18,23,32]]);
    else form(b,cloth,[-18,0,0,-6],[-8,18,30,-3],[3,22,33,-1],[17,24,33],[21,19,29]);
    const shoulderWidth=ghost?42*w:32+13*w;
    const crop=replay&&replayPrintLength(look)===61;
    // Use Studio's build multipliers on the moving replay rig.
    const frame=replay?[.91,1,1.11][look.build]:player?[.92,1,1.09][look.build]:1;
    if(replay){
      // In the enlarged view the two patterns carry the same print as
      // Studio. The short hem ends at the rib cage, above the waistband.
      const waist=(slim?24.8:31.4)*frame;
      const axilla=(slim?37:43.8)*frame;
      if(crop){
        sweep(24,b,skin,[[14,21,31],[23,20,30.8],[29,19.1,28.7],
          [36,18,waist],[41,17.8,waist],[49,18.9,waist+1],[56,20,waist+3]]);
        sweep(24,b,dark,[[46,18,waist+1],[47,21.5,waist+3],[52,22,waist+4],[56,21,waist+3]]);
        sweep(24,b,trim,[[47,22.1,waist+3.6],[48,22.4,waist+3.9]]);
      }
      const rows:Ring[]=crop?[[52,21.3,waist+3],[54,22.3,waist+5]]:[
        [12,23,33],[18,24.2,34],[23,23.8,34],[28,23,waist+1.9],
        [35,21.3,waist],[40,21.8,waist+.5],[44,21,waist],[50,22,waist+1],
      ];
      rows.push([59,23.5,waist+4],[67,slim?26.1:26,axilla-3,slim?2.5:.4],
        [75,slim?27.8:29,axilla,slim?3.4:1.2],[81,slim?27:29.4,axilla+1,slim?3:1],
        [88,26,axilla+1.4,slim?.7:0],[94,24.8,axilla+.3],[98,23.1,axilla-1],
        [102,20.4,axilla-5],[108,16.3,26],[113,12.9,16]);
      sweep(24,jersey?b+.875:b,shell,rows);
    }else{
      form(jersey?b+.875:b,shell,[12,24,34],[21,25,34],[39,20,27*w],[45,22,28*w],[49,21,28*w],
        [76,27,38*w,1],[93,24,shoulderWidth],[104,17,ghost?35*w:shoulderWidth-7],[113,12,16]);
    }
    if(replay){
      // A turned-in ribbed band closes around the waist. Keep the side
      // stripe below the band even when the forward thigh is horizontal.
      sweep(28,b,dark,[[10,23,32],[12,25.7,35.6],[15,26.2,36],[21,25.6,34.9],
        [22,25.1,34.4],[22.4,19,27]]);
      sweep(28,b,trim,[[14,26.3,36.1],[15.4,26.6,36.3]]);
    }else form(b,trim,[16,25,35],[21,26,35]);
    // Carry the nape inside the skull through the full range of
    // torso lean. Taper the throat below the hinge of the jaw.
    if(detailed)form(b+.1875,skin,[96,14,14],[109,12.5,11.6,.7],[117,11.3,10.6,1.6],
      [125,11.75,10.35,.4],[136,12,10.65,-1.4],[143,5,5,-1.5]);
    else form(b,skin,[96,14,14],[127,13,13,6]);
    if(hood&&replay){
      // Gather the fabric behind the neck. The cords follow the front
      // of the rib cage and finish below the chest stripe.
      sweep(24,b,shell,[[81,2,3,-24],[86,7,16,-25],[93,11,25,-26],[99,15,30,-22],
        [103,16,30,-19],[106,15,30,-17],[109,13,28,-16],[111,8,22,-15],[113,0,0,-15]]);
      sweep(24,b,shell,[[95,17,24],[99,21.5,27,-3],[104,23.2,29,-3],[109,22,28,-3],
        [111,19,25,-4],[112,15,20,-3],[113,13,15,-2]]);
      for(const side of [-1,1]){
        const z=side*10;
        finger(b,white,[65,1.15,1.15,30,z],[75,1.15,1.15,32,z],[84,1.15,1.15,31.5,z],[94,1.15,1.15,25,z],[99,1.15,1.15,22,z],[104,1.15,1.15,18,z]);
        finger(b,'#b9b6ad',[60,.92,1,29.3,z],[65,1.16,1.12,30,z]);
      }
    }else if(hood){
      form(b,shell,[84,7,9,-21],[91,16,30,-21],[104,17,29,-15],[109,11,15,-18],[113,0,0,-18]);
      form(b,trim,[101,15,28,-19],[104,15,28,-19]);
    }
    // The wrapped Creator design already contains a back print.
    if(!jersey&&!crop)for(let row=0;row<3;row++)for(let col=0;col<4;col++){
      if((row+col)%2) continue;
      const start=vertices.length/10;
      for(const [dy,dz] of [[0,0],[7,0],[7,7],[0,7]]){
        const y=49+row*7+dy,z=col*7+dz-14-(y-59)*.35;
        vertices.push(-27,y,z,-1,0,0,...pigment(trim),b);
      }
      indices.push(start,start+1,start+2,start,start+2,start+3);
    }
    if(!detailed){
      // Head, visor and hair. The ponytail trails horizontally in the slipstream.
      const portrait=b+(replay&&printed?1.0625:1);
      // Keep the selected jaw distinct even when the portrait atlas is
      // unavailable. Blend back into the existing fit below the visor.
      const jaw=replay?legacyPortrait[look.face].chin/(slim?.923:1):1;
      if(ghost&&!player)form(b+1,skin,[-1,0,0,12],[3,12,12,8],[13,19,17,2],[21,20,18],[36,19,18],[49,0,0]);
      else form(portrait,skin,[-2,0,0,13],[0,7,7*jaw,12],[4,13,(slim?10:12)*jaw,7],
        [11,17,(slim?14:16)*(.35+.65*jaw),4],[17,19,slim?16:18,2],[22,20,18],[35,19,18],[49,0,0]);
      form(portrait,skin,[13,1,2,20],[17,4,4,21],[25,2,3,18]);
      const stadium=ghost&&player;
      if((stadium||replay)&&look.hair===4){
        form(b+1,hair,[14,6,9,-14],[26,14,18,-7],[36,21,19,-1],[46,11,10],[49,0,0]);
      }else if(replay&&look.hair===3){
        // The cropped top clears the close shave but stays below the longer
        // cuts. Taper towards the temples and keep the forehead above the eyes.
        form(b+1,hair,[12,7,9,-13],[26,16,19,-6],[36,21,20,-1],
          [43,20,18,-2],[50,13,12,-2],[52,0,0,-3]);
        for(let i=-3;i<=3;i++){
          const z=i*4.5,edge=Math.abs(i);
          lock(b+1,hair,[-12,44,z],[0,55-edge,z-4],[17,53-edge*2,z-3],
            [20-edge,35+Math.cos(i*3),z+1],3.1);
        }
      }else{
        form(b+1,hair,[10,7,10,-12],[26,19,20,-5],[39,24,22,-3],[50,19,18,-5],[56,0,0,-8]);
      }
      const shield=hasVisor(look.accessory);
      if(player&&look.accessory===5){
        form(b+1,dark,[21,20,21,2],[24,23,22,3],[32,22,22,2],[34,20,20]);
        form(b+1.625,trim,[21,21,18,6],[25,23,21,5],[31,22,21,5]);
      }else if(!player||shield){
        // The Creator's mirror stays blue under lime or orange trim. The
        // pink variant follows the same accent choice in both views.
        const lens=replay?(look.accent===3?'#fe44a3':'#126df7'):trim;
        if(player&&look.accessory===6){
          form(b+1,dark,[22,19,17,5],[25,21,20,4],[32,21,20,4],[34,19,19,4]);
          form(b+1.5,lens,[23,20,17,6],[26,22,20,4],[32,22,20,4],[33,19,19,4]);
          form(b+1,'#c7eaff',[32,22,20.5,4],[33,22,20.5,4],[34,19,19,4]);
        }else if(player&&look.accessory===7){
          form(b+1,dark,[15,19,18,5],[20,22,21,4],[33,22,21,4],[38,19,20,4]);
          form(b+1.5,lens,[17,20,17,6],[22,23,21,4],[34,23,21,4],[36,20,20,4]);
        }else{
          if(!ghost||player)form(b+1,dark,[17,17,17,5],[21,21,19,4],[32,21,20,4],[36,19,19,4]);
          form(b+(ghost&&!player?1:1.5),lens,[19,18,17,6],[24,22,20,4],[33,22,20,4],[35,19,19,4]);
        }
      }else if(player&&look.accessory===2){
        sweep(24,b+1.375,trim,[[33,25,24],[34,26,25],[40,26,25],[41,25,24]]);
      }
      for(const side of [-1,1]){
        if(player&&look.accessory===4||!ghost&&(zoe||player&&slim&&shield)){
          hoop(b+1,side,zoe||look.accessory===4?7:5.8);
        }else if(ghost&&zoe){
          finger(b+1,'#ffb326',[4,0,0,1,side*19],[6,4,2,1,side*19],[16,2,1,1,side*19]);
        }
        if(player&&look.accessory===3){
          const ear=side*22;
          // A padded bridge behind the hairline, layered cups and anodised trim.
          finger(b+1,dark,[24,3,2,-3,ear],[42,3,2,-4,side*24],[53,3,3,-4,side*18],[58,3,2,-4,0]);
          form(b+1,dark,[11,0,0,0,ear],[13,6,4,0,ear],[20,9,5,0,ear],[27,7,4,0,ear],[30,0,0,0,ear]);
          for(const [offset,radius,colour] of [[3,7.6,trim],[4.3,5.6,dark]] as const){
            const z=ear+offset*side;
            form(b+1,colour,[20-radius,0,0,0,z],[20-radius*.73,radius*.79,1.8,0,z],
              [20,radius,2.4,0,z],[20+radius*.73,radius*.79,1.8,0,z],[20+radius,0,0,0,z]);
          }
        }
      }
      if(!ghost){
        if(braids){
          // High swept roots sit above the visor. The tail uses a second
          // joint so the plait ends lag the neck as the runner drives at the line.
          for(let i=-3;i<=3;i++){
            const side=i*4.5;
            const x=18.6-.39*Math.abs(side);
            lock(b+1,hair,[x,34+1.4*Math.cos(i*2),side],[x+2,49,side*1.12],
              [-14,66+2*Math.sin(i),side*.95],[-21,49,side*.36],4.8,true);
          }
          for(const side of [-1,1]){
            // Swept rows follow the temple round the skull to the high tie.
            for(let row=0;row<3;row++){
              const start=17+row*8;
              lock(b+1,hair,[-8+row*4,start,side*(15+row*2)],[-21,start+4,side*22],
                [-31,43+row*6,side*15],[-19,51,side*4],3.7,true);
            }
            lock(b+1,hair,[5,39,side*15],[0,30,side*23],[-4,13,side*24],[-6,6,side*20],2.7,true);
          }
        }else if(!player||replay&&look.hair===0){
          // Zak's short, sharp fan, asymmetric at the hairline.
          for(let i=-3;i<=3;i++){
            const z=i*5,h=64-3*Math.abs(i)+4*Math.cos(i*3);
            lock(b+1,hair,[9,38,z],[18,48,z],[12,51,1.35*z],[-12+3*Math.sin(i),h,2.1*z-6],6.7);
          }
          for(let i=-3;i<=3;i++){
            const z=i*5;
            lock(b+1,hair,[3,43,z],[-12,54,z*1.14],[-20,51,z*1.24],[-37,63-4*Math.abs(i),z*1.98+5],6);
            lock(b+1,hair,[-13,34,z],[-20,43,z*1.12],[-24,41,z*1.21],[-39,44-3*Math.abs(i),z*1.61+3],5.5);
          }
        }else if(look.hair===0||look.hair===1){
          // The middle runner has a loose, side-swept forelock. Leave a
          // clear silhouette between the tips and the upper visor rim.
          const lift=look.hair===1?6:0;
          for(let i=-2;i<=2;i++){
            const z=i*7,h=lift+Math.cos(i*5)*5-3*Math.abs(i);
            lock(b+1,hair,[-12,41,z],[4,64+h,z-8],[26,61+h,z+4],[20,36+Math.sin(i*2)*4,z+7],7.8);
            lock(b+1,hair,[6,42,z],[-9,66+h,z-5],[-31,54+h,z-5],[-24,29,z+4],7.3);
            for(const side of [-1,1]){
              lock(b+1,hair,[z-3,41,11*side],[z-5,56+h,16*side],[z-12,44,24*side],[z-6,32,20*side],5.3);
            }
          }
        }
        for(const side of [-1,1]){
          form(b+1,skin,[12,0,0,0,17*side],[17,3,2,1,18*side],[24,3,3,0,18*side],[26,0,0,0,17*side]);
        }
      }
      if(player&&look.hair===7){
        for(const z of [-17,17]){
          form(b+1,hair,[41,4,4,-6,z],[50,11,11,-7,z],[56,10,10,-8,z],[61,0,0,-8,z]);
        }
      }else if(player&&look.hair===8){
        for(let i=-4;i<=4;i++){
          const x=i*4;
          form(b+1,hair,[37,5,6,x],[49,8,7,x-3],[69-i*i*.94,.2,.2,x*1.6-9]);
        }
      }else if(player&&look.hair===9){
        for(let i=0;i<10;i++){
          const a=1.04+4.2*i/9,x=21*Math.cos(a),z=21*Math.sin(a);
          form(b+1,hair,[2+2*Math.cos(i),1,1,x,z],[13,7,6,x,z],[34,7,7,x,z],[47,6,6,x*.65,z*.65]);
        }
      }else if(stadium&&look.hair===1){
        // Low-poly curls, kept clear of the headband.
        for(let i=0;i<8;i++){
          const angle=i*Math.PI/4;
          const x=14*Math.sin(angle)-4,z=15*Math.cos(angle),y=48+4*(i%2);
          form(b+1,hair,[40,7,7,x,z],[y,12,11,x,z],[y+7,9,8,x-3,z],[y+11,0,0,x-3,z]);
        }
      }else if(stadium&&look.hair===2){
        form(b+1,trim,[40,11,11,-18],[45,10,11,-21],[48,9,10,-23]);
        form(b+2,hair,[-22,2,4,-94,4],[-14,10,8,-96,2],[4,13,9,-90,-2],[21,22,13,-75],[40,20,14,-49],[50,10,10,-29],[53,0,0,-25]);
        form(b+2,hair,[-27,0,0,-87,-5],[-10,9,5,-88,-8],[13,13,8,-79,-6],[33,10,10,-60]);
      }else if(braids){
        form(b+1,trim,[44,11,11,-18],[51,13,13,-18],[55,10,10,-18]);
        for(let i=-4;i<=4;i++){
          const side=i*4, spread=side*2.35;
          lock(b+2,player||i%2?hair:'#251520',[-18,48,side*.4],[-41,113-6*Math.abs(i)+6*Math.sin(i*9),side*1.12],
            [-89,15+side,spread*1.17],[-120+15*Math.cos(i*9),-56+side+16*Math.sin(i*7.7),
            spread-14+12*Math.cos(i*3)],4.7,true);
        }
      }else if(stadium&&look.hair===5){
        // Narrow separate plaits on the existing tail joint. The stadium
        // uses the light rig, not the film's multilayer fibre shader.
        form(b+1,trim,[44,11,11,-18],[51,13,13,-18],[55,10,10,-18]);
        for(let i=-3;i<=3;i++){
          const spread=i*11,offset=8*Math.sin(i*3.8);
          finger(b+2,hair,[-45+offset,1,1,-112+offset,spread],
            [-27+offset,5,4,-108+offset,spread],[3+offset,6,4,-94,spread*.93],
            [30+offset,7,5,-72,spread*.78],[51+offset,8,5,-48,spread*.56],
            [57+offset,7,5,-34,spread*.35],[48,4,3,-17,spread*.17]);
        }
      }else if(zoe||player&&(look.hair===2||look.hair===5)){
        form(b+1,hair,[30,11,14,-13],[45,16,16,-14],[56,10,9,-14],[59,0,0,-13]);
        for(let i=-2;i<=2;i++){
          const tail=b+2;
          form(tail,hair,[-32+i*6,1,1,-116+Math.abs(i)*9,i*9],[-8+i*5,11,4,-108,i*7],[12+i*4,11,4,-91,i*7],[28+i*3,18,5,-66,i*6],[44+i*3,19,5,-34,i*4],[49+i*3,6,3,-20,i*4]);
        }
      }else if(stadium&&look.hair===6){
        form(b+1,trim,[46,12,12,-10],[50,11,11,-11]);
        form(b+1,hair,[48,10,10,-12],[54,15,14,-14],[62,14,13,-15],[67,10,10,-15],[69,0,0,-15]);
      }else if(player&&look.hair===6){
        form(b+1,hair,[46,12,12,-10],[56,13,13,-13],[70,0,0,-14]);
      }else if(ghost&&(!player||look.hair<3)){
        for(let i=-4;i<=4;i++){
          const x=i*3;
          form(b+1,hair,[35,9,10,x,i*3],[45,13,9,x-5,i*4],[67-Math.abs(i)*4,.3,.3,x-21,i*7]);
        }
      }
    }
    if(!ghost&&!singlet&&!(replay&&hood)){
      form(b,shell,[96,22,30,1],[105,23,29,0],[112,21,26,-3],[119,18,21,-4]);
      form(b,trim,[115,20,24,-3],[118,19,23,-4]);
    }
    for(let i=0;i<2;i++){
      const leg=b+3+5*i,arm=leg+3;
      const bare=zoe||player&&[1,3,6].includes(look.legs);
      // A rounded patella projects forward. Narrow the tendon above it,
      // with the quadriceps swelling toward the outside of the thigh.
      const out=i?-1:1;
      // A single continuous surface in knee space. The ankle follows the
      // shin and the top ring ends 12 units below the hip under the shorts.
      if(replay){
        // More sections around the patella keep the leading contour round
        // while the existing crease helpers flex behind the knee.
        const thigh=(slim?.92:1.03)*Math.sqrt(frame);
        const outline:Ring[]=[[-91,5,5],[-69,7,8],[-55,8.5,8.5,-1],[-45,11,10,-2],
          [-36,13.6,12.2,-3.6,-.55*out],[-29,14.8,12.8,-4.2,-.55*out],
          [-22,14,12.6,-3.8],[-15,12.8,11.8,-2.1],[-9,12.1,11.8,-.7],
          [-5,12,11.8,.1],[-2,12.5,12,.8],[0,12.6,12.3,1.1],
          [3,12.4,12.1,.9],[6,12.4,12.2,.6],[13,13.4,12.6,.4],
          [23,16.6,14.8,1.1,.4*out],[35,18.3,16.3,1.7,.85*out],[43,17.1,14.9,.35],[50,16,14],[62,15,14],[79,14,13]];
        // A close fit and a loose drape both continue up to the hip.
        // Keep the existing knee pivot and the ankle in the same place.
        if(fitted||loose){
          const bag=look.legs===4?5.8:4.25;
          const fabric:Ring[]=outline.filter(([y])=>y<43).map(([y,x,z,a,c])=>{
            const ease=loose?bag*Math.min(1,Math.max(0,(y+83)/24)):0;
            return [y,x*thigh+ease,z*thigh+ease,a,c];
          });
          const extra=loose?bag:0;
          for(const [y,x,z] of [[43,18.6,16.8],[55,20,17],[68,21,17.2],[82,21,17.5],
              [91,19.5,16.5],[98,14,13],[104,5,6],[105,0,0]]){
            const drape=extra*Math.min(1,Math.max(0,(90-y)/23));
            fabric.push([y,thigh*x+drape,thigh*z+drape,-1]);
          }
          const weight=leg+1.125;
          if(capri){
            const edge:Ring=[-32,14.45*thigh,12.6*thigh,-4,-.55*out];
            sweep(16,weight,skin,[...fabric.filter(([y])=>y<-32),edge]);
            fabric.splice(0,fabric.findIndex(([y])=>y>-32),edge);
            // Align the cuff with all 16 vertices of the offset calf.
            sweep(16,leg+1,trim,[[-32.4,15.1*thigh,13.2*thigh,-4,-.55*out],
              [-29.8,15.6*thigh,13.5*thigh,-4,-.55*out]]);
          }
          sweep(16,weight,footwear?'#000000':fitted?dark:cloth,fabric);
          if(loose){
            form(leg+1,dark,[-78,10.8,10.4],[-70,11.6,11.1],[-68,11.7,11.3]);
            if(look.legs===4){
              // Outer cargo pocket, flap and zipper follow the thigh.
              const offset=(16.4*thigh+extra)*out;
              form(leg,cloth,[-60,8,1,-1,offset],[-57,11,5,-1,offset],[-36,12,5,-1,offset],[-31,10,1,-1,offset]);
              form(leg,dark,[-39,12,5.8,-1,offset],[-33,12,5.7,-1,offset],[-31,10,2,-1,offset]);
              form(leg,trim,[-55,1.2,1.3,3,offset+4.7*out],[-40,1.2,1.3,3,offset+4.7*out]);
            }
          }
        }else{
          // Retire hidden thigh rings inside the fabric. The long court
          // shorts cover the widest part of the quadriceps in full drive.
          sweep(16,leg+1.125,bare?skin:footwear?'#000000':dark,outline.map(([y,x,z,a,c])=>{
            const covered=look.legs===6&&y>=35||look.legs===1&&y>=43||look.legs===3&&y>=62;
            const fit=thigh*(covered?.82:1);
            return [y,x*fit,z*fit,a,c];
          }));
        }
      }else{
        form(leg+1.125,bare?skin:dark,[-91,8,8],[-69,7,8],[-55,8.5,8.5,-1],
          [-45,11,10,-2],[-32,14.5,12.6,-4.2,-.55*out],[-25,14.8,12.8,-4.3,-.55*out],
          [-15,12.6,11.4,-2.5],[-9,11.8,11.5,-.4],[-5,12.7,12,1.3],
          [0,13.8,12.6,2.4],[6,13.2,12.3,1.2],[13,13.4,12.6,.5],[23,16.3,14.4,1.1,.4*out],
          [35,18.3,16.6,1.8,.85*out],[50,20,17.4,1],[62,19,17],[79,20,17]);
      }
      if(replay&&bare){
        shorts(leg,out,look,(slim?.96:1.04)*Math.sqrt(frame),footwear?'#000000':cloth);
      }else if(!fitted&&!loose){
        form(leg,cloth,[-51,18,18],[-47,22,18],[-32,22,18],[-17,24,18],[-4,24,18],[6,21,17],[16,12,13],[22,0,0]);
        form(leg,trim,[-48,22,18.5],[-44,23,19]);
      }
      form(leg+1,white,[-85,10,9],[-64,9,10]);
      form(leg+1,trim,[-70,10,10],[-67,10,10]);
      if(!footwear){
        form(leg+2,player&&look.shoes===1?cloth:white,[-15,25,11,14],[-10,29,12,15],[-3,27,11,15],[3,18,10,6],[11,10,9],[12,0,0]);
        form(leg+2,trim,[-15.9,0,0,14],[-15.9,25,12,14],[-11,30,13,15]);
        form(leg+2,cloth,[-6,21,12,12],[0,16,12,8]);
        // Flex grooves in the coloured outsole read from the low chase camera.
        for(let groove=0;groove<6;groove++){
          const start=vertices.length/10;
          const x=groove*7-5;
          for(const [dx,dz] of [[0,-7],[4,-7],[4,7],[0,7]]){
            vertices.push(x+dx+dz*.23,-16,dz,0,-1,0,...pigment(dark),leg+2);
          }
          indices.push(start,start+1,start+2,start,start+2,start+3);
        }
      }
      if(replay&&!longSleeves){
        // Deltoid, biceps and triceps taper into the shared elbow.
        // A low, rounded cap keeps skin covering the joint at full flex.
        const scale=(slim?.81:1.06)*Math.sqrt(frame);
        const upper:Ring[]=[[-71,0,0,-1],[-69,6,5.7,-1],[-65.5,9,8.9,-1.1],
          [-62,10.4,10,-.8],[-58,10.3,10.1,-.4],[-53,10.7,10.5],
          [-47,13.5,11.8,.85],[-40,15,13.1,1.3],[-35,15.2,13.2,1],
          [-29,14.3,13],[-23,13.6,13,-.4],[-16,15,14,-.7]];
        if(singlet)upper.push([-8,16.1,15,-.6],[0,16,15,0,-2*out],[9,13,13,0,-4*out],[15,6,7,0,-6*out],[16,0,0]);
        sweep(20,arm,skin,upper.map(([y,x,z,a,c])=>[y,x*scale,z*scale,a,c]));
        if(!singlet){
          const size=slim?.91:1.06;
          const hem=slim&&look.top===3?-41:-30;
          const width=size*17;
          sweep(20,arm+.75,sleeve,[[hem,width,width-.5],[crop?-30:-28,width+.2,width],
            [-24,width+1,width+.3],[-16,width+1.4,width+1],[-9,width+1.6,width+1,0,-out],
            [-2,width+2,width+1,0,-2*out],[5,width+1,width+1,-.6,-5*out],
            [11,width-1,width,-1,-8*out],[15,11,15,-2,-11*out],[17,5,8,-2,-14*out],[18,0,0,-2,-16*out]]);
          sweep(20,arm,look.top===3&&!slim?white:trim,[[hem-.6,width-.6,width-1],
            [hem,width+.7,width+.5],[hem+4,width+1,width+.9],[hem+5,width+.1,width]]);
          if(crop)form(arm,trim,[-31,width+1,width+1],[-27,width+1.7,width+1.5]);
        }
        const fore:Ring[]=[[-48,4.8,4.6],[-42,6.4,6.3],[-39,7.2,7.2],[-34,8.4,8.2,.3],
          [-27,10.5,9.6,.7],[-21,11.8,10.5,1],[-14,12.2,11.4,1],[-8,11.3,10.8,.4],
          [-3,10.4,10.3],[2,9.8,9.8],[6,8.3,8.1],[9,5,4.9],[10,0,0]];
        sweep(20,arm+1,skin,fore.map(([y,x,z,a])=>[y,x*scale,z*scale,a]));
      }else{
        if(ghost||singlet)
          form(arm,skin,[-69,0,0],[-63,9,9],[-55,10,10],[-39,13,12],[-19,14,14],[1,15,14],[11,10,11],[14,0,0]);
        else if(!longSleeves)
          form(arm,skin,[-69,0,0],[-63,9,9],[-55,10,10],[-39,13,12],[-19,14,14]);
        if(!singlet){
          if(longSleeves){
            form(arm,sleeve,[-66,8,9],[-58,12,12],[-52,13,13],[-35,14,13],[-26,15,15],[-21,16,16]);
            if(ghost)form(arm+1,sleeve,[-45,11,11],[-34,11,11],[-15,14,14],[1,12,12],[11,0,0]);
            else form(arm+1,sleeve,[-44,8.5,8.5],[-40,9,9],[-37,11,11],[-32,11,11],[-15,14,14],[1,12,12],[11,0,0]);
          }
          if(ghost)form(arm,sleeve,[-30,15,15],[-18,18,17],[0,18,17],[12,14,12],[17,0,0]);
          else{
            // The seam curves in towards the clavicle. Wider inside rows
            // overlap the chest through the full arm swing and salute.
            const side=i?-1:1;
            form(arm+.75,sleeve,[-30,15,15],[-18,18,17],[-7,19,18,0,-side],
              [3,20,20,0,-4*side],[9,17,19,-1,-7*side],
              [13,13,16,-2,-10*side],[16,5,9,-2,-13*side],[17,0,0,-2,-16*side]);
          }
          form(arm,trim,[-26,17,16],[-20,18,17]);
        }
        form(arm+1,zoe?cloth:skin,[-53,7,7],[-31,9,9],[-15,11,10],[-6,11,10],[4,9,9],[8,0,0]);
      }
      if(ghost){
        form(arm+1,dark,[-75,3,2],[-71,11,10],[-62,12,10,1],[-51,8,8],[-37,9,9]);
        form(arm+1,trim,[-43,9,10],[-39,9,10]);
        form(arm+1,skin,[-72,4,5,4],[-67,6,6,6],[-60,5,5,7]);
      }else{
        // In the front shot the camera looks along the forearm. Keep the
        // four knuckles distinct, with the thumb folded across the palm.
        const side=i?-1:1, wrist=arm+1;
        form(wrist,dark,[-70,7,5],[-66,10,8],[-59,10,7],[-52,8,6],[-46,7,7],[-39,9,9]);
        form(wrist,trim,[-48,8,7.7],[-45,8.5,8.6]);
        for(let digit=0;digit<4;digit++){
          const x=7.1-digit*4.86;
          const y=[-75,-76,-75,-72][digit];
          const z=side*(2.5-.55*digit);
          finger(wrist,dark,[y,1,.9,x,z],[y+2,2.38,4.8,x,z],[y+6,2.69,6.6,x,z],
            [y+11,2.7,6,x*.97,z],[y+16,2.2,4.5,x*.88,z]);
          finger(wrist,skin,[y+.6,0,0,x,z-side*3],[y+2.7,2.2,3.8,x,z-side*5],
            [y+6,2.55,3.6,x,z-side*6],[y+10,1.8,2.3,x,z-side*5]);
        }
        finger(wrist,dark,[-69,3.6,3,7,-side*4],[-63,4.3,4,8,-side*4],[-56,3,3,7,-side*4]);
        finger(wrist,skin,[-71,0,0,3,-side*9],[-69,3.7,2.6,5,-side*9],
          [-65,3.6,3,8,-side*7],[-62,2.7,2,9,-side*5]);
      }
    }
  }
  if(replay){
    // Keep Studio meshes out of growable JS arrays. Rebase once and
    // draw the complete athlete with the original joint palette.
    const size=vertices.length+(detailed?.vertices.length??0)+(footwear?.vertices.length??0);
    if(size>65535*10)throw Error('Replay vertex budget');
    const trailStart=indices.length+(detailed?.indices.length??0)+(footwear?.indices.length??0);
    const data=new Float32Array(size),elements=new Uint16Array(trailStart);
    data.set(vertices);
    elements.set(indices);
    let offset=vertices.length,index=indices.length;
    for(const mesh of [footwear,detailed])if(mesh){
      data.set(mesh.vertices,offset);
      const start=offset/10;
      for(let i=0;i<mesh.indices.length;i++)elements[index++]=start+mesh.indices[i];
      offset+=mesh.vertices.length;
    }
    return {vertices:data,indices:elements,trailStart,
      opponentStart:trailStart,roadStart:trailStart,gateStart:trailStart,railStart:trailStart,ribbonStart:trailStart,splashStart:trailStart};
  }
  const trailStart=indices.length;
  for(let n=first;n<lanes;n++)for(const side of [-1,1]){
    const tint=pigment(['#01cfff',choices.accent[userLook.accent],opponent?choices.accent[opponent.accent]:'#f330bf'][n]);
    for(let i=0;i<=36;i++){
      const a=vertices.length/10;
      for(const y of [-1,-.15,0,.15,1])vertices.push(i/36,y,side,side+2*n,8,0,...tint,n*14);
      if(!i)continue;
      for(let j=a;j<a+4;j++)indices.push(j,j+1,j-5,j+1,j-4,j-5);
    }
  }
  const splashStart=indices.length;
  for(let n=first;n<lanes;n++)for(let i=0;i<78;i++){
    const a=vertices.length/10;
    const phase=(i*.618+n*.081)%1;
    const side=Math.sin(i*37+n),rise=160+Math.cos(i*13.8)*120;
    for(const [x,y,z] of [[-1,0,0],[1,.55,-1],[1,-.55,1]]){
      vertices.push(phase,side,rise,x,y,z,1,1,1,n*14);
    }
    indices.push(a,a+1,a+2);
  }
  const ribbonStart=indices.length;
  for(const side of [-1,1])for(let i=0;i<28;i++){
    const a=vertices.length/10;
    const tint=pigment(i%2?'#bbff00':'#f1ffff');
    for(const [dy,dz] of [[-19,0],[19,0],[19,1],[-19,1]]){
      vertices.push(0,dy,side*(i+dz)*283/28,1,1,side,...tint,0);
    }
    indices.push(a,a+1,a+2,a,a+2,a+3);
  }
  const railStart=indices.length;
  for(const sign of [-1,1]){
    const a=vertices.length/10;
    for(const [x,y] of [[-1480,0],[1480,0],[1480,84],[-1480,84]]){
      vertices.push(x,y,sign*390,0,1,0,1,1,1,0);
    }
    indices.push(a,a+1,a+2,a,a+2,a+3);
  }
  const gateStart=indices.length;
  if(!ghost){
    // Sloped, curved fascia. Local z is screen-right in the finish shot.
    const crown=(z:number)=>469-33*(z/370)**2;
    const quad=(material:number,corners:number[][])=>{
      const start=vertices.length/10;
      for(const [x,y,z,u,v] of corners)vertices.push(x,y,z,material,u,v,1,1,1,0);
      indices.push(start,start+1,start+2,start,start+2,start+3);
    };
    for(const side of [-1,1]){
      quad(3,[[-1,0],[1,0],[1,1],[-1,1]].map(([u,v])=>
        [0,v*437,side*(360+u*19),u,v]));
    }
    const panel=(z:number,v:number,depth:number)=>[depth+5*v,crown(z)+v*39,z,z,v];
    for(let i=-12;i<12;i++){
      const left=i*32,right=left+32;
      quad(1,[panel(left,-1,0),panel(right,-1,0),panel(right,1,0),panel(left,1,0)]);
    }
    // Draw the racing wordmark as strokes, without downloading a font or
    // sampling the 2D poster. Each stroke rides the bend of the fascia.
    const bar=(x:number,y:number,width:number,h:number,lean=0)=>{
      quad(2,[[0,0],[1,0],[1,1],[0,1]].map(([u,v])=>{
        const dy=y+v*h-22;
        return panel(x+width*u+lean*v+dy*.22-106,dy/39,2);
      }));
    };
    bar(0,0,10,44);bar(0,35,34,9);bar(0,18,28,8);
    bar(40,0,10,44);
    bar(58,0,10,44);bar(82,0,10,44);bar(82,0,10,44,-24);
    bar(100,0,10,44);
    bar(118,35,39,9);bar(118,18,10,21);bar(118,18,39,8);bar(147,5,10,20);bar(118,0,39,9);
    bar(165,0,10,44);bar(196,0,10,44);bar(165,18,40,9);
  }
  const base=vertices.length/10;
  const span=ghost?6800:3000;
  for(const [x,z] of [[-span,-3000],[span,-3000],[span,3000],[-span,3000]])vertices.push(x,0,z,0,1,0,1,1,1,41);
  const roadStart=indices.length;
  indices.push(base,base+1,base+2,base,base+2,base+3);
  if(base+4>65536)throw Error('Intro geometry exceeds the 16-bit index buffer');
  return {opponentStart,vertices:new Float32Array(vertices),indices:new Uint16Array(indices),roadStart,gateStart,railStart,ribbonStart,splashStart,trailStart};
}

// The common animation clock drives both footfalls and track travel.
// The opening acceleration is a continuous integral of a linear ramp.
function motionTime(t:number) {
  const x=Math.max(0,t+.34);
  return x<.67?x*x/1.34:x-.335;
}

function easeBetween(value:number,a:number,b:number) {
  const x=Math.max(0,Math.min(1,(value-a)/(b-a)));
  return x*x*(3-2*x);
}

// Shot six. Coast into a brief slow-motion chest dip, then release the
// shutter. The strip, tape, gait and spray all use the same travelled length.
function finishTravel(t:number){
  return 1180*t-780*Math.max(0,t-.425)**2+1200*Math.max(0,t-.866)**2;
}

const unitsPerMeter=190;
const rivalLane=172;

// The floor shader samples two ankle slots per lane. Match comic.vert
// (+Z forward, +X across) and undo its 12-unit toe and 18-unit height
// offsets. The root already holds the actual lead, even on a replay seek.
export function stadiumContacts(joints:Float32Array,lane:1|2):SoleContact{
  const root=4*14*lane;
  const across=lane===2?rivalLane:0;
  return (side,lateral,forward,clearance)=>{
    const i=root+4*(side>0?5:10);
    joints[i]=joints[root]+forward*unitsPerMeter-12;
    joints[i+1]=18+clearance*unitsPerMeter;
    joints[i+2]=across-lateral*unitsPerMeter;
  };
}

function pose(joints:Float32Array,twist:Float32Array,n:number,t:number,shot:number,lead?:number,meters?:number) {
  const walk=shot===6;
  const finish=shot===5;
  const leader=finish&&n===1;
  const elapsed=finish?finishTravel(t)/1370:motionTime(t);
  const phase=meters!==undefined?.08+meters/3.8:walk?t*.71+[.35,.81,.07][n]:
    elapsed/[.495,.489,.503][n]+(finish?[.17,.52,.055][n]:[.09,.61,.32][n]);
  const accel=.10+Math.max(0,1-t*.87);
  const ready=meters!==undefined?Math.max(0,1-meters/2)**2:Math.min(1,Math.max(0,-t*3.1));
  // The coaches each have a shot at the line. Their lean comes a little
  // later, so all three are still attacking when the silver jacket breaks it.
  const attack=finish?easeBetween(t,leader?.54:.64,leader?.81:.94):0;
  const release=leader?easeBetween(t,.857,1.11):0;
  const p=walk?victoryPose(phase):filmPose(phase,ready,meters!==undefined?Math.max(0,1-meters/16):finish?.21+attack*.94-release*1.98:accel);
  const base=14*n;
  const surge=n===0?-.03:.04;
  const x=lead!==undefined?lead:n===1?0:walk?-87:finish?
    -41+47*easeBetween(t,.03,.38+surge)-114*easeBetween(t,.34+surge,1.1):
    Math.min(1,Math.max(0,t*3))*(n===0?60:92)-Math.max(0,t)*(n===0?37:30);
  const swing=Math.sin((phase+.04)*Math.PI*2)*(1-ready);
  const salute=walk&&n===1?easeBetween(t,.14,.56)-.54*easeBetween(t,.57,.99):0;
  const yaw=(p.far.shoulder-p.near.shoulder)*(walk?.0032:.0021)*(1-ready)*(1-.42*attack)-.30*salute;
  const roll=Math.cos(phase*Math.PI*2)*(walk?.056:.091)*(1-ready)+.106*salute;
  const y=376-p.y;
  // Leave daylight between the inside wrists as the camera tracks left.
  const z=(n-1)*(walk?(n===2?132:121):172)+swing*(walk?4:3);
  function joint(index:number,angle:number,dx=0,dy=0,dz=0,turn=0,bank=0){
    const j=base+index;
    joints[j*4]=x+dx;
    joints[j*4+1]=y+dy;
    joints[j*4+2]=z+dz;
    joints[j*4+3]=-angle*rad;
    twist[j*2]=turn;
    twist[j*2+1]=bank;
  }
  joint(0,p.tilt,0,0,0,yaw,roll);
  const neckX=121*Math.sin(p.tilt*rad),neckY=121*Math.cos(p.tilt*rad);
  const neckZ=neckY*roll-neckX*yaw;
  const glance=walk?(n-1)*(.05+.67*Math.sin(t*Math.PI)):shot===3?(n-1)*.48*Math.max(0,t-1.22):0;
  joint(1,p.nod-6*salute,neckX,neckY,neckZ,glance,roll*.45);
  // Pivot the flowing braids at the crown rather than at the neck.
  const trail=Math.sin(phase*Math.PI*4)*7-(walk?39:0);
  const tieX=(angle:number)=>-18*Math.cos(angle*rad)+46*Math.sin(angle*rad);
  const tieY=(angle:number)=>18*Math.sin(angle*rad)+46*Math.cos(angle*rad);
  joint(2,trail,neckX+tieX(p.nod)-tieX(trail),neckY+tieY(p.nod)-tieY(trail),neckZ+45*roll*.45,.09*swing);
  [p.near,p.far].forEach((limb,i)=>{
    const l=3+5*i;
    const side=i?-1:1;
    const hip=-yaw*side*15;
    const kneeX=hip-91*Math.sin(limb.hip*rad),kneeY=-91*Math.cos(limb.hip*rad);
    joint(l,limb.hip,hip,0,16*side);
    const ankle=heelRecovery(limb.knee,walk?0:y-limb.reach,side);
    joint(l+1,limb.knee,kneeX,kneeY,16*side,ankle.turn);
    joint(l+2,limb.foot,kneeX+ankle.x,kneeY+ankle.y,16*side+ankle.z,ankle.turn*.3);
    // Carry the rising arm on the collarbone. Draw the socket towards
    // the neck as the upper arm passes vertical, then release on recoil.
    const lift=side<0?salute:0;
    const span=37-7*lift;
    const shoulder=p.shoulderX+span*side*yaw-5*lift;
    // Drive both elbows back on the dip. The upper arm and forearm open
    // around the same moving elbow. Reach forward a little to keep both
    // coaches’ visors above the fists as the front camera pushes in.
    const delay=.013+i*.051;
    const open=leader?easeBetween(t,.847+delay,1.09+delay):0;
    const draw=leader?.58*attack+.42*open:0;
    const arm=limb.shoulder*(1-draw)+draw*(39-32*open);
    // Reach toward the moving camera before opening the arms. Keeping
    // both elbows bent leaves the two coaches clear of the winner's fists.
    const forearm=limb.elbow*(1-draw)+draw*(-57-(side>0?22:14)*open);
    const elbowX=shoulder-61*Math.sin(arm*rad);
    const shoulderY=-p.shoulderY-span*side*roll+6*lift;
    const shoulderZ=span*side-p.shoulderY*roll-p.shoulderX*yaw;
    if(walk){
      const gesture=victoryArm(t,n,side,limb);
      joint(l+3,gesture.upper,shoulder,shoulderY,shoulderZ,gesture.yaw,gesture.bank);
      const [dx,dy,dz]=gesture.end;
      joint(l+4,gesture.lower,shoulder+dx,shoulderY+dy,shoulderZ+dz,gesture.wrist,gesture.tilt);
      return;
    }
    // The hand sweeps in towards the chin when the elbow is driven
    // forwards. A backward elbow swings away from the torso.
    const spread=side*(.23+.23*draw+(.88+.096*side)*open)*(1-ready);
    const elbowY=-61*Math.cos(arm*rad);
    const inward=side*(Math.max(0,-Math.sin(forearm*rad))*.36*(1-draw)+(side>0?.46:.23)*open);
    joint(l+3,arm,shoulder,shoulderY,shoulderZ,0,-spread);
    joint(l+4,forearm,elbowX,shoulderY+elbowY*Math.cos(spread),shoulderZ-elbowY*Math.sin(spread),inward,
      -side*(.35*draw+(.93+.12*side)*open));
  });
  return phase;
}

// Share the exact distance-driven joint transforms and shoe clearance
// between the live replay and the offline rig review. Slots 14..26
// belong to the centre athlete in the film palette.
export function replayPose(joints:Float32Array,twist:Float32Array,meters:number,profile?:Float32Array){
  const phase=pose(joints,twist,1,meters/7,3,0,meters);
  // Project the Studio hull or the compact outsole rings and flex grooves
  // onto the track normal as the shoe rolls over.
  function sole(bone:number){
    const j=4*bone, pitch=joints[j+3], c=Math.cos(pitch), s=Math.sin(pitch);
    let low=Infinity;
    if(profile){
      for(let i=0;i<profile.length;i+=2)low=Math.min(low,profile[i]*s+profile[i+1]*c);
    }else low=Math.min((s<0?39:-11)*s-15.9*c, (s<0?45:-15)*s-11*c, (s<0?35.61:-6.61)*s-16*c);
    const clearance=joints[j+1]+low;
    return {j,clearance,c,s,yaw:twist[bone*2]};
  }
  const near=sole(19),far=sole(24);
  const floor=Math.min(near.clearance,far.clearance);
  // Lift the whole skeleton together. Preserve flight and limb lengths.
  if(floor<0)for(let bone=14;bone<27;bone++)joints[4*bone+1]-=floor;
  return {phase,near,far,floor};
}

// No scene graph or persistent renderer. Each pass is one draw call and the
// only streamed geometry is a palette of joint transforms.
export function openReplayTrack(canvas:HTMLCanvasElement,look:Look,head?:ReplayHead){
  const scene=openTrack(canvas,look,false,undefined,true,head)
    ?? (head?openTrack(canvas,look,false,undefined,true):null);
  return scene&&{paint:scene.paintReplay,close:scene.close};
}

// Layer one holds the opponent's shirt in a duel or the portrait in the
// single-runner replay. A generic cyan ghost needs no second layer.
function uploadKit(gl:WebGL2RenderingContext,canvas:HTMLCanvasElement,look:Look,replay:boolean,opponent?:Look,shoes=false){
  const tile=canvas.ownerDocument.createElement('canvas');
  tile.width=tile.height=128;
  const ctx=tile.getContext('2d',{alpha:false});
  if(!ctx)return null;
  const texture=gl.createTexture();
  if(!texture)return null;
  const kits=opponent?[look,opponent]:[look];
  const target=gl.TEXTURE_2D_ARRAY;
  try{
    gl.bindTexture(target,texture);
    gl.texStorage3D(target,6,gl.RGBA8,tile.width,tile.height,shoes?3:replay?2:kits.length);
    gl.texParameteri(target,gl.TEXTURE_MAX_LEVEL,5);
    gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    kits.forEach((kit,i)=>{
      paintGarment(ctx,kit,'top','chest');
      gl.texSubImage3D(target,0,0,0,i,tile.width,tile.height,1,gl.RGBA,gl.UNSIGNED_BYTE,tile);
    });
    if(replay){
      paintGarment(ctx,look,'face','head');
      gl.texSubImage3D(target,0,0,0,1,tile.width,tile.height,1,gl.RGBA,gl.UNSIGNED_BYTE,tile);
      if(shoes){
        paintGarment(ctx,look,'shoes','lower');
        gl.texSubImage3D(target,0,0,0,2,tile.width,tile.height,1,gl.RGBA,gl.UNSIGNED_BYTE,tile);
      }
    }
    gl.generateMipmap(target);
    // Allocation errors can arrive as GL status instead of a JS exception.
    // Check once during setup, never during a frame.
    if(gl.getError()!==gl.NO_ERROR){
      gl.deleteTexture(texture);
      return null;
    }
    return texture;
  }catch{
    gl.deleteTexture(texture);
    return null;
  }finally{
    tile.width=tile.height=1;
  }
}

export function openTrack(canvas:HTMLCanvasElement,look:Look,ghost=false,opponentLook?:Look,replay=false,head?:ReplayHead){
  const opponent=ghost?opponentLook:undefined;
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'low-power'});
  if(!gl)return null;
  const program=gl.createProgram();
  if(!program)return null;
  const studio=replay&&head&&head.vertices.length<=25000*10?head:undefined;
  let shoes:ReplayShoes|undefined;
  try{shoes=studio?.shoes();}catch{/* Preserve the compact shoe if Studio cannot build the pair. */}
  let jerseys=replay?uploadKit(gl,canvas,look,replay,opponent,!!shoes):null;
  if(!jerseys&&shoes){
    // A refused third layer must not cost the runner their portrait.
    shoes=undefined;
    jerseys=uploadKit(gl,canvas,look,replay,opponent);
  }
  const detailed=jerseys?studio:undefined;
  const footwear=detailed?shoes:undefined;
  let defines=replay?'\n#define REPLAY':'';
  if(replay&&look.fabric===1)defines+='\n#define LIGHT_KIT';
  if(jerseys)defines+='\n#define KIT\n#define PRINT_LENGTH '+(replay?replayPrintLength(look):101)+'.0';
  if(detailed)defines+='\n#define STUDIO_HEAD';
  if(footwear){
    defines+='\n#define STUDIO_SHOES';
    if(![1,3,6].includes(look.legs))defines+='\n#define LONG_LEGS';
    if([1,2,3,4,6].includes(look.legs))defines+='\n#define LOOSE_LEGS';
    if(look.legs===7)defines+='\n#define CAPRI';
  }
  const closeProgram=()=>{
    gl.deleteTexture(jerseys);
    gl.deleteProgram(program);
  };
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
    const shader=gl.createShader(type);
    if(!shader){closeProgram();return null;}
    gl.shaderSource(shader,source.replace('#version 300 es','#version 300 es'+defines));
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
    closeProgram();
    return null;
  }
  gl.useProgram(program);
  const {vertices,indices,roadStart,gateStart,railStart,ribbonStart,splashStart,trailStart}=introKit(look,ghost,opponent,replay,!!jerseys,detailed,footwear,!replay);
  // The animation needs only this tiny profile after the mesh upload.
  const sole=footwear?.sole;
  const data=gl.createBuffer(),elements=gl.createBuffer();
  function release(){
    gl.deleteBuffer(data);
    gl.deleteBuffer(elements);
    gl.useProgram(null);
    closeProgram();
  }
  if(!data||!elements){release();return null;}
  gl.bindBuffer(gl.ARRAY_BUFFER,data);
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  // Detect a refused high-detail allocation before showing the canvas.
  // Rebuild the small mesh once, leaving the SVG visible on total failure.
  if(replay&&gl.getError()!==gl.NO_ERROR){release();return null;}
  for(let i=0;i<4;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,i===3?1:3,gl.FLOAT,false,40,i*12);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const uniform=(name:string)=>gl.getUniformLocation(program,name);
  gl.uniform3fv(uniform('accent'),pigment(choices.accent[look.accent]));
  gl.uniform3fv(uniform('skinTone'),pigment(choices.skin[look.skin]));
  if(opponent){
    gl.uniform4fv(uniform('rivalKit'),[...pigment(choices.accent[opponent.accent]),1]);
    gl.uniform3fv(uniform('rivalSkin'),pigment(choices.skin[opponent.skin]));
  }
  const pass=uniform('pass'),distance=uniform('distanceM'),eye=uniform('eye');
  const camera=uniform('camera'),focal=uniform('focal'),bones=uniform('joints');
  const finishCamera=uniform('finishCamera');
  const joints=new Float32Array(4*42);
  const homeContacts=stadiumContacts(joints,1),ghostContacts=stadiumContacts(joints,2);
  const take=uniform('take'),angles=uniform('twist'),cadence=uniform('cadence');
  const twist=new Float32Array(2*42),phases=new Float32Array(3);
  const paint=(shot:number,seconds:number,preview?:{athlete?:TrackAthlete;distance:number;leadM:number;rivalElapsed:number;remaining:number;photo:boolean},film?:TrackAthlete)=>{
    // Use the same world scale for the finish stripe and both running lanes.
    const leadX=preview?preview.leadM*unitsPerMeter:0
    const t=shot===2?seconds-2:seconds;
    const walk=shot===6, finish=shot===5;
    for(let i=0;i<3;i++){
      // Keep the unused lane (including its projected shadow) off the track.
      const lead=preview?[-5000,0,leadX][i]:film&&i!==1?-5000:undefined;
      const laneTime=preview&&i===2?preview.rivalElapsed:t
      phases[i]=pose(joints,twist,i,laneTime,shot,lead);
    }
    const filmMeters=finish?55.2+finishTravel(t)/unitsPerMeter:walk?62+t*204/unitsPerMeter:motionTime(t)*1370/unitsPerMeter;
    const athlete=preview?preview.athlete?.step(preview.distance-preview.remaining,preview.distance,false,homeContacts):film?.step(filmMeters,60);
    const rival=opponent?undefined:preview?.athlete?.step(Math.max(0,preview.distance-preview.remaining+preview.leadM),preview.distance,true,ghostContacts);
    if(athlete)phases[1]=athlete.phase;
    if(rival)phases[2]=rival.phase;
    gl.uniform2fv(angles,twist);
    gl.uniform3fv(cadence,phases);
    // Continuous crane drop into a shoulder-height pursuit. Ramp the
    // orbit to catch the three runners in profile at the last stride.
    const sweep=Math.max(0,Math.min(1,t/2));
    const launch=Math.max(0,Math.min(1,(.11-t)/.57));
    const crane=launch*launch*(3-2*launch);
    const pan=sweep*sweep*(3-2*sweep);
    const theta=-1.74+1.17*pan+.64*crane;
    const dist=733+153*pan-80*crane+22*Math.sin(2*sweep*Math.PI);
    const rush=Math.max(0,Math.min(1,(t-.23)/.77));
    const dive=rush*rush*(3-2*rush);
    // Separate finish camera for the simulated last strides. Tie the crane
    // motion to remaining distance so seeking cannot desync it from the feet.
    // Take the final turn from a high diagonal into a low front dolly.
    // The lens closes on the chest only after all three lanes are readable.
    const descend=finish?easeBetween(t,.015,.805):0;
    const push=finish?easeBetween(t,.76,1.14):0;
    const photo=preview?.photo
    gl.uniform1i(finishCamera,photo?1:0)
    const action=photo?Math.max(0,1-preview.remaining/12):0
    const tilt=action*action*(3-2*action)
    // Open over the sprinter’s shoulder, then ease into the chase.
    const pushOff=athlete&&!photo?1-easeBetween(t,.02,.92):0;
    const here:Vector=photo?[875-480*tilt,495+285*tilt,305+565*tilt]:
      preview?[-930+88*dive+286*pushOff,307-94*dive+319*pushOff,48+92*Math.sin(t*.66)-400*pushOff]:
      walk?[788-132*t,82+56*t,107-199*t]:
      finish?[483+302*descend-119*push,1115-972*descend-26*push,289-237*descend-63*push]:
      [4+dist*Math.sin(theta),69+144*pan+386*crane,dist*Math.cos(theta)];
    // Widen the shot around the pair when a late start separates the lanes.
    const extra=Math.max(0,Math.abs(leadX)-235)
    const center=photo?leadX*.5-38:extra*.5*Math.sign(leadX)
    here[0]+=center
    if(extra){
      if(photo){
        // Turn down the straight for large separations. This keeps both
        // lanes inside the narrow portrait frame without moving either runner.
        const turn=easeBetween(extra,75,980)
        here[0]+=extra*turn*.99
        here[1]+=extra*(.68-.24*turn)
        here[2]+=extra*(.8-.65*turn)
      }else{
        here[1]+=extra*.38
        here[0]-=extra*.85
      }
    }
    const aspect=canvas.width/canvas.height;
    const wide=easeBetween(aspect,.72,1.52);
    // Frame the crest as the camera drops, then follow the winner.
    const lift=finish?easeBetween(t,.38,.58)*(1-easeBetween(t,.61,.855))*66:0;
    const aim=photo?229:preview?235-102*pushOff:walk?196+14*t:finish?101+83*descend+39*push+lift+wide*descend*36:171-39*crane;
    const f=unit([(finish?24:44)+center-here[0],aim-here[1],(preview?78:0)-here[2]]);
    const r=unit(cross(f,[0,1,0]));
    const u=cross(r,f);
    const bank=photo?-.089+.11*tilt:preview?.023*Math.sin(t*.66):walk?.036-.06*t:finish?-.17+.195*descend-.055*push:-.11*Math.sin(sweep*Math.PI)+crane*.055;
    const right=add(r,u,bank),up=add(u,r,-bank);
    gl.uniform3fv(eye,here);
    const view=[right[0],up[0],f[0],right[1],up[1],f[1],right[2],up[2],f[2]];
    gl.uniformMatrix3fv(camera,false,view);
    // Reverse the frontal camera's screen axis across the portrait cut,
    // keeping Zak on the left and Zoe on the right without changing lanes.
    // A landscape film cut needs a closer lens on the three lanes.
    // The preview has its own camera distance, independent of the film.
    const focus=walk?Math.min(1.76,3.28*aspect):
      finish?Math.min(1.46,3.21*aspect)+wide*(.54+.06*descend-.18*push):
      photo?1.48:preview?1.58:1.58+wide*(.82-.18*crane);
    gl.uniform2f(focal,(finish||walk?-1:1)*focus*canvas.height/canvas.width,focus);
    gl.uniform4fv(bones,joints);
    gl.uniform1f(take,shot);
    const travelled=preview?915-preview.remaining*unitsPerMeter:walk?t*204:finish?finishTravel(t):motionTime(t)*1370;
    gl.uniform1f(distance,travelled);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(pass,0);
    gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,roadStart*2);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const shotView={view,eye:here,focus,aspect:finish||walk?-aspect:aspect};
    const runners=(reflection:boolean)=>{
      gl.uniform1f(pass,reflection?1:2);
      // Never draw the film's legacy body, even for one failed pass.
      athlete?.draw(shotView,reflection);
      rival?.draw(shotView,reflection,leadX,rivalLane);
    };
    runners(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if(!walk){
      gl.uniform1f(pass,6);
      // Reveal the crest after the crane clears the runners (510 ms).
      // Cut it with the illustrated finish layer at 1.158 s.
      const end=finish&&travelled>596&&travelled<1052?roadStart:gateStart;
      gl.drawElements(gl.TRIANGLES,end-railStart,gl.UNSIGNED_SHORT,railStart*2);
    }
    runners(false);
    if(finish||(preview&&preview.remaining<9)){
      gl.uniform1f(pass,5);
      gl.drawElements(gl.TRIANGLES,railStart-ribbonStart,gl.UNSIGNED_SHORT,ribbonStart*2);
    }
    gl.depthMask(false);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE,gl.ONE,gl.ONE);
    gl.uniform1f(pass,3);
    if(shot===3||finish)
      gl.drawElements(gl.TRIANGLES,splashStart-trailStart,gl.UNSIGNED_SHORT,trailStart*2);
    if(!walk&&t>=-.26){
      gl.uniform1f(pass,4);
      gl.drawElements(gl.TRIANGLES,ribbonStart-splashStart,gl.UNSIGNED_SHORT,splashStart*2);
    }
    gl.depthMask(true);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  };
  // A cutout for the local ghost preview. No per-frame reads or extra clock.
  const paintGhost=(seconds:number,rig?:TrackAthlete,meters=0,total=1)=>{
    const lane=opponent?172:0;
    if(opponent)pose(joints,twist,2,seconds,4,0);
    else pose(joints,twist,1,seconds,3);
    gl.uniform2fv(angles,twist);
    const rival=opponent?undefined:rig?.step(meters,total,true);
    const pushOff=rival?1-easeBetween(meters,0,2.05):0;
    const here:Vector=[-630+225*pushOff,232+210*pushOff,lane-158-340*pushOff];
    const f=unit([-here[0],162-51*pushOff-here[1],lane-here[2]]);
    const right=unit(cross(f,[0,1,0])),up=cross(right,f);
    gl.uniform3fv(eye,here);
    const view=[right[0],up[0],f[0],right[1],up[1],f[1],right[2],up[2],f[2]];
    gl.uniformMatrix3fv(camera,false,view);
    gl.uniform2f(focal,3.04*canvas.height/canvas.width,3.04);
    gl.uniform4fv(bones,joints);
    gl.uniform1f(take,-1);
    gl.uniform1f(distance,seconds);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(pass,2);
    rival?.draw({
      eye:here,focus:3.04-.6*pushOff,aspect:canvas.width/canvas.height,view
    },false);
  };
  // The trace owns horizontal position. Distance also drives the joints
  // and camera, so pausing or seeking does not advance another clock.
  const paintReplay=(meters:number,total:number)=>{
    const {phase,near,far,floor}=replayPose(joints,twist,meters,sole);
    gl.uniform2fv(angles,twist);
    gl.uniform3f(cadence,0,phase,0);
    const launch=1-easeBetween(meters,0,5);
    const pan=easeBetween(meters/total,0,1);
    // Keep the chest visible along the straight. Swing behind only
    // when the runner crosses the last marked sector.
    const angle=.76-.27*pan-.71*easeBetween(meters/total,.72,1);
    const here:Vector=[640*Math.sin(angle),144+55*pan,640*Math.cos(angle)];
    const f=unit([19-9*launch-here[0],193-21*launch-here[1],-here[2]]);
    const right=unit(cross(f,[0,1,0])),up=cross(right,f);
    gl.uniform3fv(eye,here);
    gl.uniformMatrix3fv(camera,false,[right[0],up[0],f[0],right[1],up[1],f[1],right[2],up[2],f[2]]);
    const focus=2.88;
    gl.uniform2f(focal,focus,focus);
    gl.uniform4fv(bones,joints);
    // Use the close-up materials but never trigger the film's winner pose.
    gl.uniform1f(take,5);
    gl.uniform1f(distance,0);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(pass,2);
    gl.drawElements(gl.TRIANGLES,trailStart,gl.UNSIGNED_SHORT,0);

    // Project the shadow centres onto the track with this frame's camera.
    // Coordinates are fractions of the square canvas, relative to its centre.
    function ground(x:number,z:number){
      const dot=(axis:Vector)=>(x-here[0])*axis[0]-here[1]*axis[1]+(z-here[2])*axis[2];
      const scale=.5*focus/dot(f);
      return {x:dot(right)*scale,y:-dot(up)*scale,scale};
    }
    function contact({j,clearance,c,s,yaw}:typeof near){
      const height=clearance-Math.min(0,floor);
      const air=easeBetween(height,0,63);
      // Move the pressure centre towards the toe on push-off. Gradually
      // replace the narrow contact patch with a softer airborne shadow.
      const offset=(14+22*easeBetween(-s,0,.7))*c+16*s;
      const x=joints[j]+offset*Math.cos(yaw)-height*.18, z=joints[j+2]-offset*Math.sin(yaw);
      const p=ground(x,z),front=ground(x+24,z);
      const angle=Math.atan2(front.y-p.y,front.x-p.x);
      const width=(25+42*Math.abs(c)+25*air)*p.scale;
      return {...p,angle,width,height:(15+23*air)*p.scale,opacity:.94-.87*air};
    }
    const body=ground(joints[56]-16,joints[58]);
    const flight=easeBetween(floor,0,57);
    return [
      {...body,angle:0,width:(255+45*flight)*body.scale,height:41*body.scale,opacity:.65-.23*flight},
      contact(near),contact(far)
    ];
  };
  return {paint,paintGhost,paintReplay,close(){
    release();
    canvas.width=canvas.height=1;
  }};
}
