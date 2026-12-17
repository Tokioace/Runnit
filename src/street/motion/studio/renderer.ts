import { catalogueTarget } from './catalogueTarget.ts';
import type { Frame } from '../Runner';
import type {Look} from '../settings';
import { changedTiles, paint, tiles } from './garments';
import { palette, sameCut, stride, tailor, type Model, type Sample, type Stance } from './mesh';

// Single draw call. Shared pose indices keep the hood, face, gloves and
// equipment aligned. Replay and stadium preview reuse the wardrobe
// material and exact vertex data. Live measurement never opens this renderer.
const vertex=`#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 color;
layout(location=3) in vec3 seam;
#ifdef PROFILE_RACE
layout(location=4) in vec3 weights;
uniform vec4 strideBones[50];
#ifdef PROFILE_STADIUM
uniform mat3 trackView;
uniform vec2 trackLens;
uniform vec3 trackTarget;
uniform bool mirror;
out float opacity;
#else
uniform vec2 strideTarget;
#endif
// Normalized dual-quaternion blending matches the team stride. Keep
// place and seam in bind space for the original Studio shading.
void stridePose(inout vec3 q,inout vec3 norm){
  int i=2*int(weights.x), j=2*int(weights.y);
  vec4 a=strideBones[i], b=strideBones[j];
  float t=weights.z/255.;
  float w=dot(a,b)<0.?-t:t;
  vec4 u=a*(1.-t)+b*w;
  vec4 d=strideBones[i+1]*(1.-t)+strideBones[j+1]*w;
  float k=inversesqrt(dot(u,u));
  u*=k;
  d*=k;
  q*=.01;
  q+=2.*(cross(u.xyz,cross(u.xyz,q)+u.w*q)+u.w*d.xyz-d.w*u.xyz+cross(u.xyz,d.xyz));
  norm+=2.*cross(u.xyz,cross(u.xyz,norm)+u.w*norm);
#ifndef PROFILE_STADIUM
  q.yz-=strideTarget;
  q*=100.;
#endif
}
#endif
uniform vec3 dyes[5];
uniform vec3 camera; // yaw, lens distance, height
uniform vec3 crop;
uniform vec3 idle;
uniform vec3 pivot; // x, pitch, z
out vec3 normal;
out vec3 eye;
out vec3 cloth;
out vec2 uv;
out vec3 place;
flat out int finish;
mat2 turn(float a){float s=sin(a), c=cos(a);return mat2(c,-s,s,c);}
void main(){
  int joint=int(seam.z)/16;
  finish=int(seam.z)%16;
  vec3 q=p;
  q.xz-=pivot.xz;
  vec3 norm=n;
#ifdef PROFILE_RACE
  // The stadium already has moving contact shadows under the two soles.
  if(finish==9){gl_Position=vec4(0.,0.,2.,1.);return;}
  stridePose(q,norm);
#else
  if(joint==1){
    q.y+=idle.x*smoothstep(100.,140.,q.y);
    q.z*=1.+idle.x*.023;
  } else if(joint==2){
    q.y+=idle.x;
    q.xz=turn(idle.y)*q.xz;
    norm.xz=turn(idle.y)*norm.xz;
  } else if(joint==3){
    float w=clamp((142.-q.y)/60.,0.,1.);
    q.y+=idle.x;
    q.z+=idle.z*w*sign(q.x);
    q.x+=idle.x*sign(q.x)*w;
    q.x+=idle.z*w*sign(q.x)*.71;
  }
  float w=smoothstep(60.,147.,q.y);
  q.x+=.51*w*idle.z;
#endif
#ifdef PROFILE_STADIUM
  // Studio runs down +Z in metres. Use the track's +X axis and the
  // same projection as teamStadium, including the wet-track reflection.
  q=vec3(q.z,q.y+trackTarget.x,-q.x)*190.+vec3(trackTarget.y,0.,trackTarget.z);
  vec3 view=trackView*(q-camera);
  eye=vec3(-view.xy,view.z);
  normal=trackView*vec3(norm.z,norm.y,-norm.x);
  normal.z=-normal.z;
  opacity=mirror?.53*(1.-smoothstep(0.,177.,q.y)):1.;
  if(mirror)view=trackView*(vec3(q.x,-q.y,q.z)-camera);
  gl_Position=vec4(view.xy*trackLens,view.z-14.,view.z);
#else
  q.xz=turn(camera.x)*q.xz;
  norm.xz=turn(camera.x)*norm.xz;
  q.xy-=crop.xy;
  // Use a modest downward angle for inspection so the laces
  // and outside of the shoes can both be inspected while rotating.
  float tilt=pivot.y;
  q.yz=turn(-tilt)*q.yz;
  norm.yz=turn(-tilt)*norm.yz;
  eye=vec3(-q.x,-q.y,camera.y-q.z);
  normal=norm;
  gl_Position=vec4(q.xy*(2.*camera.y)/vec2(camera.z,crop.z),-q.z,eye.z);
#endif
  cloth=color;
  if(finish==13&&joint==2)cloth.b=1.;
  if(color.r<0.)cloth=dyes[int(-color.r)-1];
  // The uncovered ridge is brighter than the crossing underneath.
  if(finish==7 && color.r==-4.)cloth=min(vec3(1.),cloth+color.g*(1.01*cloth*(1.-cloth)+vec3(.09,.034,.009)));
  // Keep contact shading on the neck, forearm and fingers as they turn.
  if(finish==8&&(joint==3||joint==1))cloth*=1.-color.g+color.b;
  if(finish==8 && joint==1 && p.y<120.){
    // Shade beneath the cropped rib knit and within the abdominal folds.
    float x=abs(seam.x-.5)*96.;
    float t=seam.y;
    float mid=1.-smoothstep(.1,2.4,x);
    float side=1.-smoothstep(0.,2.,abs(x-8.+6.*(t-.5)));
    float pocket=1.-smoothstep(.02,.095,length(vec2(x*.069,t-.621)));
    float shade=.46*(1.-smoothstep(.1,.37,t))+.18*smoothstep(.61,.85,t);
    cloth*=1.-shade-.135*mid-.12*side-.22*pocket;
  }
  if(finish==11){
    float fade=smoothstep(.62,1.,seam.y)*(.32+.36*(1.-smoothstep(167.,174.,p.y)));
    cloth=mix(cloth,dyes[2],fade);
  }
  uv=seam.xy;
  place=p;
}`;
const fragment=`#version 300 es
precision highp float;
precision highp int;
in vec3 normal;
in vec3 eye;
in vec3 cloth;
in vec2 uv;
in vec3 place;
flat in int finish;
uniform sampler2D atlas;
#ifdef ATHLETE
uniform vec3 dyes[5];
#endif
uniform float hem;
uniform float closing;
#ifdef PROFILE_STADIUM
in float opacity;
uniform bool ghost;
#endif
out vec4 pixel;
void main(){
#ifdef PROFILE_STADIUM
  if(opacity<=0.)discard;
#endif
  if(finish==9){
    float d=length((uv-.5)*2.);
    float a=.82*(1.-smoothstep(.42,1.,d));
    pixel=vec4(vec3(.002,.047,.115)*a,a);
    return;
  }
  vec3 N=normalize(normal), V=normalize(eye);
  // Two-sided cloth, hair and lightweight jewellery have visible interiors.
  if(dot(N,V)<0. && finish!=13 && !(finish==1 && place.y<160.)) N=-N;
  float facing=clamp(dot(N,V),0.,1.);
  vec3 base=cloth;
  if(finish>0&&finish<=4){
    vec2 cell=vec2((finish-1)%2,(finish-1)/2);
    vec2 st=clamp(uv,.004,.996);
    if(finish==4)st.y*=.75;
    base=texture(atlas,(cell+st)*.5,-.65).rgb;
    if(finish==1 && closing>0.){
      // A lid covers the iris. The tear duct stays fixed at the inner
      // corner and the upper lashes meet the shallower lower arc.
      float x=(abs(uv.x-.5)-.12)/.071;
      float wing=min(1.,x*x);
      float top=.469+.029*wing-.008*x;
      float shut=.507-.009*wing-.008*x;
      float bottom=.512-.014*wing-.008*x;
      float lash=mix(top,shut,closing);
      float lower=mix(bottom,shut,closing);
      float y=uv.y;
      float w=clamp(fwidth(y),.0015,.007);
      float mask=(1.-smoothstep(.77,1.09,abs(x)))*smoothstep(.446,.469,y)*(1.-smoothstep(.511,.527,y));
      float open=smoothstep(lash-w,lash+w,y)*(1.-smoothstep(lower-w,lower+w,y));
      float depth=clamp((lash-y)*25.,0.,1.);
      float crease=1.-smoothstep(.001,.006+w,abs(y-lash+.017+.01*closing));
      float line=1.-smoothstep(.0006,.004+w,abs(y-lash));
      vec3 lid=textureLod(atlas,.5*vec2(uv.x,.577-depth*.025),1.).rgb;
      lid*=vec3(.93,.83,.79)*(.77+.23*sin(depth*3.14));
      base=mix(base,lid*(1.-line*.73-.15*crease),mask*smoothstep(0.,.27,closing)*max(1.-open,line));
    }
  }else if(finish==10){
    base=texture(atlas,vec2(.5,.875)+clamp(uv,.014,.986)*vec2(.5,.125),-.55).rgb;
    float weave=uv.x*193.+uv.y*34.;
    float thread=1.-smoothstep(.08,.47,fwidth(weave));
    base*=1.+thread*.085*sin(weave*6.28)*cos(uv.y*220.);
  }
  bool skin=finish==1||finish==8;
#ifdef ATHLETE
  skin=skin||finish==13;
  if(finish==12){
    vec3 accent=mix(vec3(.04,.91,1.),vec3(1.,.043,.54),uv.y);
    float x=cloth.x,y=cloth.y,z=cloth.z;
    base=vec3(.071,.11,.18);
    float cut=103.+.13*x;
    float stripe=y-134.-.22*x;
    if(y>cut){
      base=mix(vec3(.11,.137,.20),vec3(.14,.20,.28),smoothstep(115.,146.,y));
      if(x>13.8-.24*abs(y-122.) && x<19.)base*=.67;
      if(abs(stripe)<1.6)base=accent;
      if(abs(stripe+3.)<.24)base=vec3(.94,.96,1.);
      if(x>21.)base*=.52;
      float seam=x-12.+.22*abs(y-122.);
      base+=vec3(.065,.067,.077)*(1.-smoothstep(.04,.22,abs(seam)));
      float fold=sin(.96*y+.16*x+.3*sin(.69*x))+.4*cos(1.54*y-.41*x);
      base*=1.+.21*fold*(1.-smoothstep(103.,122.,y));
      // Small white team emblem on the left breast.
      vec2 badge=(vec2(place.x,y)-vec2(8.,142.))*.56;
      badge.x-=badge.y*.36;
      float cap=length(vec2(badge.x-.21,badge.y-.39)*vec2(.81,1.));
      float leg=abs(badge.x+.67*badge.y-.16);
      if(z>6.&&abs(badge.x)<1.28&&abs(badge.y)<1.){
        if((cap<.59&&cap>.21&&badge.x>.11)||(abs(badge.x+.47)<.24)
        ||(abs(badge.y-.805)<.174&&badge.x>-.99&&badge.x<.19)||
        (abs(badge.y-.012)<.174&&badge.x>-.47&&badge.x<.23)||(leg<.31&&badge.y<.05))base=vec3(1.);
      }
      if(uv.x<2.&&x>21.)base=accent;
    }else{
      if(x>15.+(92.-y)*.071)base=accent;
      if(y>cut-4.)base=vec3(.03,.05,.08);
      if(y<72.)base=vec3(.035,.048,.076);
    }
    if(uv.x<1.1)base=vec3(.071,.09,.147);
    if(uv.x<.22)base=accent;
    float meshDensity=abs(sin(11.*place.x)*cos(13.*place.y));
    base*=1.-.22*meshDensity*(1.-smoothstep(.05,.26,fwidth(place.y)));
  }
  if(finish==13){
    base=dyes[2];
    base=mix(base,texture(atlas,uv*.5,-.45).rgb,cloth.g);
  }
#endif
  bool gloss=finish==5||finish==6;
  bool hair=finish==7;
  // The left windows are sunlit. The opposite bank reflects the blue room.
  vec3 key=normalize(vec3(-.93,.76,.69));
  vec3 sun=normalize(vec3(-.83,.53,-.3));
  vec3 glass=normalize(vec3(.93,.23,-.27));
  float k=dot(N,key);
  float skylight=.5+.5*N.y;
  float diffuse=.64*max(k,0.)+.21*smoothstep(-.26,.39,k);
  vec3 shade=mix(vec3(.16,.18,.26),vec3(.36,.44,.55),skylight);
  if(skin)shade=mix(vec3(.22,.108,.095),vec3(.41,.27,.21),skylight);
  float occlusion=1.;
  if(finish==8){
    // Keep the contact under the jaw local to the neck. A horizontal
    // cut at shoulder height leaves a hard stripe on sleeveless outfits.
    float jaw=155.3+.48*(7.-place.z);
    float neck=.21+.72*smoothstep(-.72,3.25,jaw-place.y+1.36*abs(N.x));
    neck+=.135*(1.-smoothstep(.1,.45,dot(base,vec3(.22,.71,.07))));
    neck=mix(neck,.79,smoothstep(160.2,162.8,place.y));
    float inner=1.-smoothstep(6.,12.,abs(place.x));
    float arm=.76+.24*smoothstep(0.,9.,abs(place.y-127.));
    occlusion=mix(arm,neck,inner*smoothstep(137.,145.,place.y));
    // Soft contact on the inner thighs, fading out above the knees.
    occlusion*=1.-.33*(1.-smoothstep(1.,11.,abs(place.x)))
      *smoothstep(47.,71.,place.y)*(1.-smoothstep(76.,89.,place.y));
  }
#ifdef ATHLETE
  if(finish==13){
    float h=place.y*mix(1.,1.0588,cloth.b>.5?0.:cloth.r);
    float neck=smoothstep(145.,151.,h)*(1.-smoothstep(156.,160.,h));
    occlusion*=1.-neck*.48*smoothstep(-.15,.72,N.z);
    occlusion*=1.-.47*smoothstep(65.,70.,h)*(1.-smoothstep(70.,74.,h))*(1.-smoothstep(16.,21.,abs(place.x)));
  }
#endif
  if(finish==2)occlusion*=.69+.31*smoothstep(0.,7.,abs(place.y-145.));
  if(finish==4)occlusion*=.53+.47*smoothstep(0.,11.,abs(place.x));
  if(finish==1)occlusion*=.64+.36*smoothstep(0.,5.4,175.-place.y);
  if(finish==2){
    // Soft contact from the collar, especially under the jaw.
    float collar=1.-smoothstep(4.,14.,abs(place.x));
    occlusion*=1.-.41*collar*smoothstep(137.,150.,place.y);
    occlusion*=1.-.39*smoothstep(14.,21.,abs(place.x))*smoothstep(110.,129.,place.y);
    occlusion*=.76+.24*smoothstep(96.,101.,place.y);
  }
  if(finish==3)occlusion*=.53+.47*smoothstep(16.,24.,abs(place.x));
  if(finish==8){
    float sleeve=smoothstep(16.,23.,abs(place.x));
    float warm=1.-smoothstep(.087,.53,abs(k-.26));
    base*=1.-.14*sleeve*warm*smoothstep(86.,96.,place.y)*(1.-smoothstep(135.,145.,place.y));
  }
  if(finish==4)occlusion*=.56+.44*smoothstep(0.,5.,abs(place.y-94.));
  // Warp/weft on close-ups, fading before the texels become subpixel.
  if(finish>=2 && finish<=4){
    vec2 weave=uv*vec2(212.,248.);
    vec2 pixelSize=fwidth(weave);
    float detail=1.-smoothstep(.15,.55,max(pixelSize.x,pixelSize.y));
    base*=1.+detail*.076*cos(weave.x*6.28)*sin(weave.y*6.28);
  }
  vec3 c=base*(shade+diffuse*vec3(1.,.94,.86))*occlusion;
  if(finish==2||finish==3||finish==4||finish==10){
    // Keep room for the weave on white cloth. Dark fabric picks up a
    // wider skylight on curved folds, tapering off in contact shadows.
    float lustre=(1.-.53*dot(base,vec3(.22,.71,.07)))*occlusion;
    float fold=pow(max(0.,dot(N,normalize(vec3(-.27,.87,.42)))),7.);
    float facingUp=dot(N,normalize(vec3(.32,.68,.77)));
    float strip=smoothstep(.87,.97,facingUp)*smoothstep(.17,.43,N.y);
    c+=lustre*(vec3(.122,.108,.114)*fold+vec3(.038,.057,.091)*strip);
    c+=base*.12*smoothstep(-.14,.42,k)*occlusion;
    c+=vec3(.014,.042,.083)*smoothstep(.17,.78,N.x)*skylight;
  }
  float spec=pow(max(0.,dot(N,normalize(key+V))),gloss?70.:hair?28.:20.);
  c+=spec*occlusion*vec3(1.,.89,.78)*(skin?.092:gloss?.54:hair?.025:.046);
  vec3 R=reflect(-V,N);
  if(finish==5){
    // Iridium shifts towards violet at grazing angles. The frame shades
    // the upper lip, while the atrium travels over the curved lens.
    bool pink=cloth.r>.7&&cloth.b>.44&&cloth.g<.4;
    vec3 tint=pink?vec3(.91,.012,.64):vec3(.014,.23,.95);
    vec3 flash=pink?vec3(.99,.21,1.):vec3(.044,.76,1.);
    vec3 depth=pink?vec3(.19,.012,.22):vec3(.018,.035,.19);
    float arc=atan(R.x,R.z);
    float h=.74*(uv.y-.48)-.57*(R.y+.17)-.074*R.x;
    float sky=1.-smoothstep(-.25,.04,h);
    float band=1.-smoothstep(.015,.27,abs(h+.093));
    float tintShift=1.-smoothstep(.41,.96,facing);
    c=mix(depth,tint,.24+.53*sky+.13*R.z);
    c=mix(c,vec3(.31,.044,.68),.58*tintShift);
    c=mix(c,flash,.51*band);
    c+=tint*.51*smoothstep(.04,.31,h);
    c*=.53+.47*smoothstep(.11,.29,uv.y);

    // The thin reflected strips fade into a single highlight on small
    // portraits. Filter the continuous angle before splitting the panes.
    float window=arc+.57*h;
    float width=clamp(fwidth(window),.006,.4);
    float row=window*1.57;
    float mullion=abs(fract(row)-.5);
    float panes=(1.-smoothstep(.07,.22,width))*smoothstep(-.86,-.38,R.z);
    float sill=1.-smoothstep(.008,.045+.12*width,abs(h));
    // Reflect the broad, shaded uprights of the studio between the
    // skylights. Keep the saturated horizon on the curved lower bevel.
    float pillars=.5+.5*cos(5.4*window-1.31*R.y);
    c*=.46+.54*pillars;
    c+=flash*.12*sill;
    c+=panes*flash*(1.-smoothstep(.02,.07+width,mullion))*(.09+.19*sill);
    float left=abs(window+.85);
    c+=flash*.84*(1.-smoothstep(.05,.25,left))*smoothstep(.11,.32,uv.y);
    float streak=abs(window-.56);
    float core=1.-smoothstep(.014,.043+.52*width,streak);
    float halo=1.-smoothstep(.03,.38,streak);
    float glint=1.-smoothstep(.015,.17,length(vec2(streak,h+.094)));
    c+=flash*(.72*halo+.38*(1.-smoothstep(.013,.052+width,abs(left-.25))));
    c+=vec3(.88,.96,1.)*(core*min(1.,.067/width)*(.37+.72*band)+1.4*glint*glint);
  }
  if(finish==11){
    // Soft stubble, without the broad highlight ribbons of long hair.
    vec2 grid=uv*vec2(330.,105.);
    vec2 cell=fract(floor(grid)*vec2(.1031,.11369));
    cell+=dot(cell,cell.yx+19.19);
    float speck=fract((cell.x+cell.y)*cell.x);
    vec2 size=fwidth(grid);
    c*=.92+(speck-.5)*.39*(1.-smoothstep(.77,2.1,max(size.x,size.y)));
  }
  float glint=1.;
  if(hair){
    // A fibre follows the length (v) of its own lock, not the screen.
    // Reconstruct its tangent from the existing geometry; the sign is
    // irrelevant to the cylindrical lobe. Guard the poles of tight curls.
    vec3 T=dFdy(eye)*dFdx(uv.x)-dFdx(eye)*dFdy(uv.x);
    T-=N*dot(T,N);
    float t2=dot(T,T);
    T*=inversesqrt(max(t2,1.e-14));
    float across=uv.x*6.2831853;
    float wave=sin(across*3.+uv.y*4.)+.24*sin(across*8.-uv.y*6.);
    // Use whole revolutions at the UV seam. Fade out sub-pixel grain
    // in the catalogue and during the pull back to a full body shot.
    float strand=uv.x*7.+.112*wave;
    float coarse=sin(strand*6.2831853)*(1.-smoothstep(.20,.65,fwidth(strand)));
    float grain=uv.x*13.+.095*wave;
    float detail=1.-smoothstep(.15,.66,fwidth(grain));
    float fine=uv.x*27.+.29*wave;
    float fibre=.68*coarse+.81*sin(grain*6.2831853)*detail
      +.72*sin(fine*6.2831853)*(1.-smoothstep(.15,.66,fwidth(fine)));
    vec3 H=normalize(V+key);
    float along=dot(T,H);
    float band=1.-smoothstep(.015,.43,abs(along+.09*wave+.05*fibre));
    float edgeLight=1.-smoothstep(.02,.15,abs(abs(along)-.36));
    float light=smoothstep(-.18,.54,k);
    float sheen=smoothstep(0.,1.e-12,t2)*light*smoothstep(.04,.44,facing);
    // Let the pigment show through the reflection. The inner part of
    // each lock sits in shadow, especially at the temples.
    float root=.65+.35*smoothstep(169.,178.,place.y);
    glint=(.69+.09*wave+.25*fibre)*(.68+.32*smoothstep(.0,.45,uv.y));
    c*=(.49+.24*light)*(.90+.071*wave+.23*fibre);
    c+=sheen*(band*vec3(.142,.091,.064)+edgeLight*vec3(.033,.024,.021))
      *max(0.,.84+.16*wave+.52*fibre);
    c+=vec3(.024,.036,.061)*pow(max(0.,dot(N,normalize(vec3(.48,.49,.82)))),8.);
    c*=root;
  }
  if(skin) {
    // Warm penumbra around skin and a cooler, thinner secondary bounce.
    float wrap=1.-smoothstep(.03,.54,abs(k-.03));
    c+=occlusion*(base*vec3(.16,.082,.046)*wrap
      +vec3(.024,.042,.072)*max(0.,N.x)+vec3(.032,.023,.016)*smoothstep(.32,.86,k));
  }
  if(finish==1) {
    // The iris catches a small reflection from the high window. Let
    // it travel with the view, then disappear under the upper eyelid.
    vec2 iris=vec2(abs(uv.x-.5)-.12,uv.y-.49);
    float orbit=1.-smoothstep(.2,1.,length(iris*vec2(11.,23.)));
    c+=vec3(.036,.038,.045)*orbit*(1.-smoothstep(.12,.52,dot(base,vec3(.22,.71,.07))));
    vec2 spot=vec2(uv.x-.5-sign(uv.x-.5)*.12,iris.y)+vec2(.004+.005*N.x,.004);
    float gleam=1.-smoothstep(.001,.008,length(spot));
    float openLid=1.-smoothstep(.0,.42,closing);
    // Reflect the window in the iris and retain the shadow cast by the upper lid.
    float cornea=1.-smoothstep(.008,.034,length(iris*vec2(1.,1.39)));
    float reflection=cornea*smoothstep(.0,.018,iris.y);
    float white=orbit*smoothstep(.023,.043,abs(iris.x))*(1.-smoothstep(.0,.017,abs(iris.y)));
    c+=openLid*(vec3(.7,.81,.91)*gleam+vec3(.13,.092,.077)*reflection
      +vec3(.22,.21,.235)*white*smoothstep(.12,.41,base.g));
    // Keep detail in the albedo of the lit cheek and at the temples.
    float sunlight=smoothstep(.15,.94,k);
    c=mix(c,base*(.79+.31*sunlight),.19+.23*sunlight);
    float brow=1.-smoothstep(.7,2.1,abs(place.y-166.5));
    c*=1.-.11*smoothstep(0.,1.,N.y)*brow;
    c+=occlusion*(vec3(.028,.026,.031)+base*vec3(.101,.072,.061)*smoothstep(.12,.95,N.z));
    c*=.93+.07*smoothstep(159.,164.,place.y);
    // Warm bounce under the tip and across the near wing. Restrict its
    // extent in face UVs so the nose still reads in profile on rotation.
    vec2 nose=(uv-vec2(.5,.65))*vec2(11.,20.);
    float bounce=(1.-smoothstep(.05,1.,dot(nose,nose)))*(1.-smoothstep(-.4,.28,k));
    c=mix(c,base*vec3(1.09,.92,.89)+vec3(.039,.035,.044),.67*bounce);
    // A small softbox over the nose ridge, cheek and lower lip.
    float high=pow(max(0.,dot(N,normalize(V+key))),11.);
    float bridge=1.-smoothstep(.014,.045,abs(uv.x-.5));
    float glossLip=1.-smoothstep(.003,.031,abs(uv.y-.807));
    float teeth=1.-smoothstep(.011,.039,abs(uv.y-.766));
    float centre=1.-smoothstep(.075,.132,abs(uv.x-.5));
    float enamel=teeth*centre*smoothstep(.37,.74,base.b);
    float noseBand=1.-smoothstep(.02,.12,abs(uv.y-.628));
    c+=vec3(.25,.206,.19)*high*(noseBand*(.45+.53*bridge)+glossLip*centre);
    c+=vec3(.24,.24,.26)*enamel;
    c*=.99+.05*smoothstep(.05,.18,abs(uv.x-.5));
    // Warm reflected light reaches the lower cheeks above the lip.
    // Keep the local skin colour and let the existing nose bounce take over.
    vec2 cheek=(uv-vec2(.5,.677))*vec2(3.7,12.8);
    float fill=(1.-smoothstep(.04,1.,dot(cheek,cheek)))*(1.-smoothstep(-.12,.56,k));
    float tone=dot(base,vec3(.22,.71,.07));
    c+=base*vec3(.34,.30,.23)*fill*(1.-.67*bounce)*(1.-smoothstep(.15,.47,tone));
  }

#ifdef ATHLETE
  if(finish==13){
    // Soften the shadows on the cheeks, keep detail around the eyes.
    vec2 iris=vec2(abs(uv.x-.5)-.121,uv.y-.492);
    float orbit=1.-smoothstep(.48,1.,length(iris*vec2(10.,24.)));
    float cheek=smoothstep(.5,.86,uv.y);
    float lift=cloth.g*(.24+.39*orbit+.13*cheek);
    c=mix(c,base*vec3(1.055,1.,.96),lift);
    // Return diffuse light from the floor and a soft frontal window to
    // deeply shaded planes, without brightening teeth or filling the pupil.
    float fill=cloth.b*(1.-smoothstep(.13,.37,dot(dyes[2],vec3(.22,.71,.07))));
    float softbox=pow(max(0.,dot(N,normalize(vec3(.23,.48,1.)))),6.);
    float diffuseSky=.6+.4*N.y;
    c+=fill*occlusion*(.28*base*diffuseSky+vec3(.078,.070,.071)*softbox+
      vec3(.044,.044,.061)*(.6*orbit*cloth.g+.54*diffuseSky));
  }
#endif
  if(finish==6) c+=pow(max(0.,R.y),6.)*.29;
  float rim=pow(1.-facing,2.3);
  c*=mix(1.,.89,float(finish==3));
  // Separate warm grazing light from cool fill. Keep the two lobes
  // directional so the silhouette does not acquire a uniform outline.
  float gold=max(0.,dot(N,sun));
  float blue=max(0.,dot(N,glass));
  vec3 edge=vec3(1.,.51,.19)*gold*gold*(.38+1.18*rim)
    +vec3(1.,.77,.39)*rim*smoothstep(.28,.81,gold);
  edge+=vec3(.19,.66,1.)*blue*blue*(.25+.94*rim);
  edge+=vec3(.83,.94,1.)*rim*max(0.,N.y)*.55;
  edge+=vec3(.024,.059,.106)*max(0.,-N.y);
  if(finish==1){
    float cheek=1.-smoothstep(.11,.39,abs(uv.x-.5));
    c+=vec3(.05,.031,.022)*cheek*smoothstep(.45,.64,uv.y)*(1.-smoothstep(.67,.92,uv.y));
    c+=vec3(.066,.048,.037)*pow(max(0.,dot(N,normalize(V+key))),6.)*cheek;
  }

  // A warm reflection from the upper windows falls across the left rim.
  c+=edge*(skin?.58+.37*rim:hair?glint*(.65+.32*rim):finish==11?.35:.69)*occlusion;
  float rake=max(0.,dot(N,normalize(vec3(-1.,.5,.04))));
  float window=smoothstep(.33,.97,rake);
  float glow=pow(max(0.,dot(N,normalize(vec3(-1.,.93,-.37)))),7.);
  c+=vec3(1.,.49,.11)*occlusion*glint*(.39*glow+.26*window*rim);
  if(skin){
    c+=vec3(.235,.127,.028)*window*occlusion;
    c+=vec3(.36,.25,.081)*pow(rake,9.)*occlusion;
  }
  if(finish==1){
    float side=abs(uv.x-.5);
    c*=1.-.18*smoothstep(.13,.36,side)*smoothstep(.44,.73,uv.y);
    // Soften the join to the hair cap and resolve the fine roots only
    // at close range. The small variation stays on the scalp as it turns.
    float strand=uv.x*187.+uv.y*17.*sin(uv.x*14.);
    float detail=1.-smoothstep(.18,.62,fwidth(strand));
    float tuft=sin(uv.x*191.+uv.y*22.);
    float grain=sin(6.283*strand+tuft)*sin(uv.x*477.+uv.y*28.);
    float root=cloth.r+.028*tuft+.042*detail*grain;
    c*=.63+.37*smoothstep(.16,.69,root);
    float under=(1.-smoothstep(154.,159.,place.y))*(1.-smoothstep(-.48,.15,N.y));
    float join=1.-smoothstep(-.15,3.1,place.y-155.75-.494*(7.-place.z));
    c*=(1.-.17*under)*(1.-.49*join);
  }
  if(finish==8 && place.y<76.){
    float light=smoothstep(-.5,6.5,hem-place.y);
    c*=mix(vec3(.54,.49,.59),vec3(1.),light);
    c*=.77+.23*smoothstep(23.,26.,place.y);
  }
  if(skin){
    // Compress only the sunlit highlights. Preserve the hue of the selected skin.
    float peak=max(c.r,max(c.g,c.b));
    float extra=max(0.,peak-.82);
    c*=1.-.59*(extra*extra/(.31+extra))/max(.01,peak);
  }
  c*=mix(.67,1.,smoothstep(.4,4.,place.y));
  float throat=finish==1 ? (1.-smoothstep(157.,160.,place.y)) : 0.;
  c*=mix(.81,1.,max(throat,smoothstep(.02,.14,facing)));
  c=mix(c,vec3(.014,.047,.12),.22*(1.-smoothstep(.03,.13,facing))*(1.-throat));
#ifdef ATHLETE
  if(finish==13 && cloth.g>.5 && abs(uv.y-.492)<.04){
    // Keep the baked colour and lid shape. The mobile fill and rim lights
    // would otherwise leak into the concave edge of the eye socket.
    vec2 iris=vec2(abs(uv.x-.5)-.121,uv.y-.492);
    float orbit=1.-smoothstep(.87,1.17,length(iris*vec2(12.,30.)));
    float light=(.73+.25*smoothstep(-.015,.012,iris.y))*(1.-.25*closing);
    float interior=(1.-smoothstep(.037,.061,abs(iris.x)))*(1.-smoothstep(.008,.020,abs(iris.y+.06*iris.x)));
    float radius=length(iris*vec2(1.,1.45));
    float ring=smoothstep(.008,.017,radius)*(1.-smoothstep(.018,.024,radius));
    float white=smoothstep(.020,.028,radius)*smoothstep(.11,.37,base.g);
    vec3 globe=mix(base,vec3(.85,.805,.786)*(.70+.36*base.g),white*interior*.58);
    float bounce=cloth.b*(1.-smoothstep(.13,.37,dot(dyes[2],vec3(.22,.71,.07))));
    globe*=light;
    globe+=bounce*(1.-.94*interior)*(vec3(.032,.035,.046)+.29*base);
    globe=mix(globe,vec3(.065,.036,.027),1.-smoothstep(.010,.016,radius));
    globe+=ring*vec3(.23,.136,.057)*smoothstep(-.009,.008,iris.y);
    // The two existing spheres already supply curved normals. Bow the
    // cornea slightly and reflect the key and the broader studio window.
    vec2 bulge=vec2(iris.x*sign(uv.x-.5),-iris.y);
    vec3 offset=vec3(bulge*vec2(11.,14.)+vec2(0.,mix(.077,.010,cloth.r)),0.);
    vec3 cornea=normalize(N+offset-N*dot(offset,N));
    vec3 halfLight=normalize(V+vec3(-.27,.245,.91));
    float glint=pow(max(0.,dot(cornea,halfLight)),205.);
    float sky=pow(max(0.,dot(cornea,normalize(V+vec3(.46,.37,.78)))),34.);
    globe+=interior*(vec3(.87,.95,1.)*glint*(1.-.81*white)+vec3(.066,.116,.175)*sky);
    c=mix(c,globe,orbit);
  }
  if(finish==13 && closing>0. && cloth.g>.5){
    // The surface of the eye has a steeper normal than a closed lid.
    // Cover the reflection as well as the eye with softly shaded skin.
    float x=(abs(uv.x-.5)-.121)/.071;
    float arc=min(1.,x*x);
    float shut=.507-.009*arc-.008*x;
    float lash=mix(.467+.030*arc-.008*x,shut,closing);
    float lower=mix(.514-.014*arc-.008*x,shut,closing);
    float y=uv.y, w=clamp(fwidth(y),.0015,.007);
    float mask=(1.-smoothstep(.72,1.10,abs(x)))*smoothstep(.438,.462,y)*(1.-smoothstep(.510,.528,y));
    float open=smoothstep(lash-w,lash+w,y)*(1.-smoothstep(lower-w,lower+w,y));
    float depth=clamp((lash-y)*23.,0.,1.);
    float crease=1.-smoothstep(.001,.006+w,abs(y-lash+.018+.016*closing));
    float line=1.-smoothstep(.001,.005+w,abs(y-lash));
    vec3 lid=textureLod(atlas,.5*vec2(uv.x,.579-depth*.025),1.).rgb;
    lid*=vec3(.88,.81,.77)*(.79+.21*sin(depth*3.14)-.14*crease);
    c=mix(c,lid*(1.-line*.86),mask*smoothstep(0.,.25,closing)*max(1.-open,line));
  }
  if(finish==13){
    // The smile follows the portrait seam. Suppress hard rim highlights
    // where the upper and lower lip meet on the neutral mesh.
    vec2 lip=uv-vec2(.5,.760);
    float centre=1.-smoothstep(.115,.158,abs(lip.x));
    float seam=centre*(1.-smoothstep(.013,.029,abs(lip.y)));
    vec3 smile=base*vec3(1.,1.015,1.03)*(.72+.27*centre*smoothstep(.12,.44,base.b));
    c=mix(c,smile,cloth.g*seam);
    float glossLip=centre*(1.-smoothstep(.003,.026,abs(lip.y-.037)));
    c+=cloth.g*glossLip*vec3(.117,.087,.095)*smoothstep(.10,.74,k);
  }
#endif
  // Roll off bright spots before display clipping to retain sleeve detail.
  c=mix(vec3(dot(c,vec3(.22,.71,.07))),c,skin?.98:1.08);
  vec3 shoulder=max(c-.76,vec3(0.));
  c=clamp(c,0.,.76)+.24*shoulder/(shoulder+.24);
  pixel=vec4(c,1.);
#ifdef PROFILE_STADIUM
  pixel.rgb+=vec3(.08,.39,.57)*rim+.027*vec3(.12,.7,1.);
  if(ghost){
    vec3 ice=mix(vec3(.015,.19,.61),vec3(.09,.71,.96),clamp(.41+.49*dot(N,sun),0.,1.));
    pixel.rgb=ice+.34*pixel.rgb+vec3(.8,1.,1.)*pow(1.-facing,1.8);
  }
  pixel.a=opacity;
#endif
}`;

// Half-close in roughly one 30 Hz frame, reopen more gradually.
// Stills, catalogue passes and reduced motion always use time zero.
// The portrait viewer only wakes for the first blink in this cycle.
export const blinkOnset=3.2;
export const blinkSpan=.232;
function eyelids(seconds:number){
  const phase=seconds%13;
  const elapsed=phase-(phase<5?blinkOnset:phase<9?7.7:11.1);
  if(elapsed<=0||elapsed>=blinkSpan)return 0;
  const t=Math.min(1,elapsed/.078,(blinkSpan-elapsed)/.132);
  return t*t*(3-2*t);
}

// Only the hair and dye tools turn the head to show a tie or fade.
// Saved images and the face inspector always use the same front view.
export const welcomeTilt=-.085;
export type StudioFrame=Frame|'welcome';
export function studioAngle(frame:StudioFrame,hair?:number){
  if(frame==='welcome')return .61;
  if(frame==='shoes')return -1.48;
  if(frame==='portrait'&&hair!==undefined){
    if(hair===6)return -1.26;
    if(hair===2||hair===5)return -.93;
    return -.67;
  }
  return frame==='head'||frame==='portrait'?-.39:-.55;
}

export type Lens={x:number;y:number;width:number;height:number;distance:number};
export function frameFor(frame:StudioFrame,aspect:number,sample=false):Lens{
  if(frame==='welcome'){
    const height=Math.max(113,91/aspect);
    return {x:-2,y:133,width:height*aspect,height,distance:141};
  }
  // Fit each silhouette, independent of notch, orientation or text size.
  const cuts:Record<Frame,[number,number,number,number,number]>={
    body:[0,90,194,88,535], portrait:[0,162.6,49,51,149], head:[0,165,44,41,135],
    shoes:[0,9,29,46,106], legs:[0,56,112,71,275], top:[0,132,115,95,277],
  };
  const [x,y,h,w,distance]=cuts[frame];
  if(!sample&&frame==='portrait'){
    // Keep the top knot inside short viewports. On taller phones use
    // more of the space between the model selector and the glasses.
    const height=Math.max(51,47/aspect);
    return {x,y:Math.max(160.5,189-height*.5),height,width:height*aspect,distance};
  }
  const height=Math.max(h,w/aspect);
  if(frame==='shoes')return {x,y:height*.212+3,height,width:height*aspect,distance};
  return {x,y:!sample&&frame==='body'?height*.462:y,height,width:height*aspect,distance};
}
// All catalogue photographs use the same material shaders and pattern as
// the athlete. Only the camera and garment visibility change. The offscreen
// framebuffer is read bottom up, so flip the projection rather than pixels.
const hems=[12,63,12,73,12,12,51,33];
export type CataloguePart=Sample|'hair'|'accessory';
function productLens(field:CataloguePart,look:Look):[Lens,number]{
  const fit=(x:number,y:number,width:number,angle:number,distance=300):[Lens,number]=>
    [{x,y,width,height:-width*1.25,distance},angle];
  if(field==='hair'){
    // A three-quarter view exposes the knot and the rear arc of the braids.
    const tied=look.hair===2||look.hair===5;
    if(look.hair===6)return fit(0,168,34,studioAngle('portrait',look.hair),220);
    return fit(tied?1.5:-1.6,168,tied?36:29,tied?-1.07:-.64,220);
  }
  if(field==='accessory'){
    // Show one ear in profile for headphones and jewellery. Sunglasses
    // and headbands need a frontal view to compare their silhouettes.
    const side=look.accessory===3||look.accessory===4;
    return fit(side?-.9:-1.6,look.accessory===4?163:165,side?27:24,side?-.81:-.3,207);
  }
  if(field==='face')return fit(-1.64,165.7,23,-.21,191);
  if(field==='shoes')return fit(-5.4,look.shoes===0?6.6:8,34,-1.15,101);
  if(field==='legs'){
    const hem=hems[look.legs];
    return fit(1.7,(hem+99)*.5,Math.max(52,(105-hem)*.84),-.35);
  }
  const span=[.94,1,1.08][look.build]*(look.model?.94:1);
  return fit(look.model===1&&look.top===3?4.5:0,123,Math.max(70,80*span),-.36);
}

// A hand reaches past the shoulder as it swings through profile. Open
// the lens through those angles and return to the hero framing at Home.
export function turningLens(lens:Lens,yaw:number):Lens{
  const shift=yaw-studioAngle('welcome');
  const side=Math.sin(shift);
  const reach=Math.min(1,1.33*Math.abs(side));
  const rear=(1-Math.cos(shift))*.5;
  // Follow the extended hand instead of shrinking the whole figure
  // towards the opposite rail. Leave more room below the waist in profile.
  const x=lens.x+side*(15+7*Math.cos(shift))-6*rear+5*reach*reach;
  const span=91+71*reach+21*rear;
  const scale=Math.max(1,span/lens.width,(113+16*rear+22*reach)/lens.height);
  return {...lens,x,y:lens.y-7*reach,width:lens.width*scale,height:lens.height*scale};
}

export function renderer(canvas:HTMLCanvasElement,portraitsReady:boolean|readonly boolean[]=false,exportCatalogue=false,reference?:Model,heads?:ReadonlyArray<Model|undefined>,running?:{weights:Uint8Array;fitted:boolean;stadium?:boolean}) {
  // Keep geometry, paint and blinking on the same readiness snapshot. A
  // retry in another view must not change an already-fitted fallback.
  const ready=typeof portraitsReady==='boolean'?[portraitsReady,portraitsReady]:[!!portraitsReady[0],!!portraitsReady[1]];
  const matched=reference?undefined:heads?.map((head,id)=>ready[id]?head:undefined);
  const fittedHeads=matched?.some(Boolean)?matched:undefined;
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:false});
  if(!gl) return null;
  const program=gl.createProgram();
  if(!program)return null;
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader=gl.createShader(type);
    if(!shader){gl.deleteProgram(program);return null;}
    const studioHead=running?running.fitted:reference||fittedHeads;
    const variant=type===gl.FRAGMENT_SHADER?(studioHead?'ATHLETE':''):(running?'PROFILE_RACE':'');
    const flag=running?.stadium?variant+'\n#define PROFILE_STADIUM':variant;
    gl.shaderSource(shader,flag?source.replace('#version 300 es','#version 300 es\n#define '+flag):source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null;}
  gl.useProgram(program);
  if(!running?.stadium)gl.enable(gl.DEPTH_TEST);
  const camera=gl.getUniformLocation(program,'camera'), crop=gl.getUniformLocation(program,'crop'), idle=gl.getUniformLocation(program,'idle');

  const pivot=gl.getUniformLocation(program,'pivot');
  const hem=gl.getUniformLocation(program,'hem');
  const closing=gl.getUniformLocation(program,'closing');
  const dyes=gl.getUniformLocation(program,'dyes[0]');
  // Comparing "Mein Look" swaps two cuts. Keep their original CPU arrays
  // (at most 7 MiB total), never a second live VAO, texture or GPU buffer.
  const budget=7*1024*1024;
  const cuts:{look:Look;model:Model;stance:Stance;bytes:number}[]=[];
  function liveModel(look:Look,stance:Stance){
    const index=cuts.findIndex(entry=>entry.stance===stance&&sameCut(entry.look,look));
    if(index>=0){
      const [hit]=cuts.splice(index,1);
      cuts.unshift(hit);
      return hit.model;
    }
    // Drop the oldest arrays before tessellating a third cut.
    if(cuts.length===2)cuts.pop();
    const model=tailor(look,undefined,stance,fittedHeads?.[look.model]);
    // The two poses have unequal sizes. Let either borrow space from
    // the other without retaining a third mesh or exceeding the cap.
    const bytes=model.vertices.byteLength+model.indices.byteLength;
    if(cuts.length&&cuts[0].bytes+bytes>budget)cuts.pop();
    if(bytes<=budget)cuts.unshift({look:{...look},model,stance,bytes});
    return model;
  }
  function layer(catalogue=false) {
    // Program uniforms are shared by both vertex arrays. Rebind the live
    // palette after a catalogue readback, just like the atlas and hem.
    const colours=new Float32Array(15);
    let edge=0;
    const vao=gl.createVertexArray(), buffer=gl.createBuffer(), index=gl.createBuffer(), atlas=gl.createTexture();
    const joints=running&&!catalogue?gl.createBuffer():null;
    const pattern=document.createElement('canvas');
    pattern.width=pattern.height=catalogue?256:512;
    const ctx=pattern.getContext('2d',{alpha:false});
    function dispose(){
      if(joints)gl.deleteBuffer(joints);
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(buffer);
      gl.deleteBuffer(index);
      gl.deleteTexture(atlas);
      pattern.width=pattern.height=1;
    }
    if(!ctx||!vao||!buffer||!index||!atlas||(running&&!joints)){dispose();return null;}
    function bind(){
      gl.uniform3fv(dyes,colours);
      gl.uniform1f(hem,edge);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bindTexture(gl.TEXTURE_2D,atlas);
    }
    bind();
    // Allocate all mip levels once. The live paint canvas is one quarter
    // of the texture, so no readback or pixel-store changes are needed.
    if(!catalogue)gl.texStorage2D(gl.TEXTURE_2D,11,gl.RGBA8,1024,1024);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
    for(let i=0;i<4;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,stride*4,i*12);
    }
    if(joints&&running){
      gl.bindBuffer(gl.ARRAY_BUFFER,joints);
      gl.bufferData(gl.ARRAY_BUFFER,running.weights,gl.STATIC_DRAW);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4,3,gl.UNSIGNED_BYTE,false,3,0);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    }
    let previous:Look|undefined;
    function dye(look:Look,sample?:Sample){
      colours.set(palette(look));
      gl.uniform3fv(dyes,colours);
      if(sample){
        const side=sample==='face'?512:256;
        if(pattern.width!==side)pattern.width=pattern.height=side;
        paint(ctx,look,sample,undefined,ready[look.model]);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pattern);
      }else{
        const dirty=changedTiles(look,previous);
        if(!dirty.length)return;
        for(const tile of dirty){
          const [x,y]=tiles[tile];
          paint(ctx,look,undefined,tile,ready[look.model]);
          gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,gl.RGBA,gl.UNSIGNED_BYTE,pattern);
        }
        previous={...look};
      }
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    function upload(look:Look,sample?:Sample,stance:Stance='idle'){
      edge=hems[look.legs];
      gl.uniform1f(hem,edge);
      const model=sample?tailor(look,sample,'idle',fittedHeads?.[look.model]):reference??liveModel(look,stance);
      gl.bufferData(gl.ARRAY_BUFFER,model.vertices,gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.indices,gl.DYNAMIC_DRAW);
      dye(look,sample);
      return {elements:model.indices.length,shoe:model.shoe,opticsCount:model.opticsCount};
    }
    return {bind,upload,dye,dispose};
  }
  const live=layer();
  if(!live){gl.deleteProgram(program);return null;}
  let full:ReturnType<typeof live.upload>={elements:0,shoe:undefined,opticsCount:0};
  let cut:Look;
  let stance:Stance='idle';
  function fit(look:Look,next:Stance='idle'){
    if(cut&&stance===next&&sameCut(cut,look)){
      live.dye(look);
      return;
    }
    full=live.upload(look,undefined,next);
    stance=next;
    cut={...look};
  }
  function draw(lens:Lens,angle:number, t:number, width=canvas.width,height=canvas.height, elements=full.elements,inspect=false,skip=0,pitch=0){
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(camera,angle,lens.distance,lens.width);
    gl.uniform3f(crop,lens.x,lens.y,lens.height);
    gl.uniform1f(closing,ready[cut?.model]?eyelids(t):0);
    if(reference)gl.uniform3f(idle,0,0,0);
    else gl.uniform3f(idle,.55*Math.sin(t*1.72),.081*Math.sin(t*.89),1.09*Math.sin(t*1.21));
    const shoe=inspect&&full.shoe;
    if(shoe)gl.uniform3f(pivot,shoe.center[0],.21,shoe.center[2]);
    else gl.uniform3f(pivot,0,pitch,0);
    gl.drawElements(gl.TRIANGLES,shoe?shoe.count:elements-skip,gl.UNSIGNED_SHORT,(shoe?shoe.first:skip)*2);
  }
  function copy(target:HTMLCanvasElement,frame:Frame,angle:number) {
    // A lost context can yield a valid, transparent image before the
    // loss event reaches React. Never replace cached art with that image.
    if(gl.isContextLost())throw Error('Studio image unavailable');
    const width=target.width, height=target.height;
    draw(frameFor(frame,width/height,true),angle,0,width,height);
    const out=target.getContext('2d');
    out.clearRect(0,0,width,height);
    out.drawImage(canvas,0,canvas.height-height,width,height,0,0,width,height);
    if(gl.isContextLost())throw Error('Studio image unavailable');
  }
  function catalogue(){
    const product=layer(true);
    if(!product)return null;
    const target=catalogueTarget(gl,exportCatalogue);
    if(!target){product.dispose();return null;}
    return {
      dispose(){target.dispose();product.dispose();},
      take(field:CataloguePart,look:Look){
        return target.take((width,height)=>{
          product.bind();
          const {elements}=product.upload(look,field==='hair'||field==='accessory'?'face':field);
          const [lens,angle]=productLens(field,look);
          draw(lens,angle,0,width,height,elements);
        });
      }
    };
  }
  let shelf:ReturnType<typeof catalogue>|undefined;
  function sample(field:CataloguePart,look:Look){
    try {
      if(shelf===undefined)shelf=catalogue();
      return shelf?.take(field,look);
    } finally {
      live.bind();
    }
  }
  function dispose(){
    cuts.length=0;
    shelf?.dispose();
    live.dispose();
    gl.deleteProgram(program);
  }
  function preview(lens:Lens,angle:number,t:number,shoe:boolean,uncovered=false){
    const greeting=stance==='welcome';
    const view=greeting?turningLens(lens,angle):lens;
    draw(view,angle,t,canvas.width,canvas.height,full.elements,shoe,uncovered?full.opticsCount:0,greeting?welcomeTilt:0);
  }
  const bones=running?gl.getUniformLocation(program,'strideBones[0]'):null;
  const target=running&&!running.stadium?gl.getUniformLocation(program,'strideTarget'):null;
  function sprint(transforms:Float32Array,frame:{height:number;distance:number;yaw:number;center:number;lead:number}){
    gl.uniform4fv(bones,transforms);
    gl.uniform2f(target,frame.center,frame.lead);
    const size=frame.height*100;
    draw({x:0,y:0,width:size,height:size,distance:frame.distance*100},frame.yaw,0);
  }
  const track=running?.stadium?{
    view:gl.getUniformLocation(program,'trackView'),lens:gl.getUniformLocation(program,'trackLens'),
    target:gl.getUniformLocation(program,'trackTarget'),mirror:gl.getUniformLocation(program,'mirror'),
    ghost:gl.getUniformLocation(program,'ghost'),
  }:undefined;
  // The track owns its viewport, blending, depth and all clears.
  function stadium(transforms:Float32Array,rise:number,shot:{eye:number[];view:number[];focus:number;aspect:number},
    reflection:boolean,ghost:boolean,x:number,lane:number){
    if(!track||!bones||!full.elements)throw Error('Missing stadium profile');
    gl.useProgram(program);
    live.bind();
    gl.uniform4fv(bones,transforms);
    gl.uniform3fv(camera,shot.eye);
    gl.uniform3f(track.target,rise,x,lane);
    gl.uniformMatrix3fv(track.view,false,shot.view);
    gl.uniform2f(track.lens,shot.focus/shot.aspect,shot.focus);
    gl.uniform1i(track.mirror,reflection?1:0);
    gl.uniform1i(track.ghost,ghost?1:0);
    gl.drawElements(gl.TRIANGLES,full.elements,gl.UNSIGNED_SHORT,0);
  }
  const hasFittedHead=(model:number)=>!!fittedHeads?.[model];
  return {fit,draw,copy,dispose,sample,preview,hasFittedHead,sprint,stadium};
}
