#version 300 es
precision highp float;
in vec3 n;
in vec3 eye;
in vec3 base;
in vec3 local;
flat in int tag;
uniform vec3 skinColor;
uniform float closing;
uniform float model;
out vec4 pixel;
#ifdef MAP_VIEW
uniform bool mapShadow;
uniform vec3 mapSun;
uniform float mapNight;
uniform vec3 target;
in float mapHeight;
#endif
#ifdef STADIUM
in float opacity;
in float soleDown;
uniform bool ghost;
#endif
// Studio tailoring in centimetres on the undeformed RCB2 surface. Motion,
// lane, reflection and camera never enter these pattern coordinates.
uniform highp vec4 outfit;
uniform highp vec4 features;
uniform vec3 fabricColor;
uniform vec3 accentColor;
flat in int shoePart;
const vec3 navy=vec3(.026,.056,.145);
const vec3 pearl=vec3(.89,.96,1.);
float aaWidth=.1;
float reflectivePrint=0.;
float paint(float distanceToEdge){
  return 1.-smoothstep(-aaWidth,aaWidth,distanceToEdge);
}
float stripe(float d,float radius){
  return paint(abs(d)-radius);
}
// White tape on pale fabric needs separation only along its edge.
// Use the pattern's existing antialias coverage so even wide stripes
// retain their chosen centre colour without another texture lookup.
vec3 binding(vec3 under,float coverage){
  vec3 colour=mix(under,accentColor,coverage);
  if(fabricColor.r>.78&&accentColor.r>.9&&accentColor.b>.9)
    colour=mix(colour,navy,1.25*coverage*(1.-coverage));
  return colour;
}
float panelBox(vec2 uv,vec2 size){
  vec2 d=abs(uv)-size;
  return max(d.x,d.y);
}
// Italic R, with an open counter and a cut tip on the lower leg.
float insignia(vec2 pos,float size){
  vec2 q=pos/size;
  q.x-=.3*q.y;
  float stem=panelBox(q+vec2(.38,0.),vec2(.12,.5));
  float bowl=panelBox(q-vec2(0,.21),vec2(.47,.29));
  bowl=max(bowl,abs(q.y-.21)+q.x-.61);
  bowl=max(bowl,-panelBox(q-vec2(.02,.21),vec2(.21,.094)));
  float tip=max(abs(q.x+.83*q.y+.067)-.15,abs(q.y+.25)-.25);
  return paint(min(min(stem,bowl),tip)*size);
}
float checks(vec2 pos,float size){
  vec2 q=pos/size;
  q.x+=3.5-.24*q.y;
  float y=q.y+.5-mod(floor(q.x),2.);
  return paint(max(abs(q.x-3.5)-3.5,abs(y)-.5)*size);
}
// Number 13 with an angled shoulder, clipped corners and a split waist.
float court(vec2 p){
  p.x-=.09*p.y;
  float one=panelBox(p+vec2(3.3,0.),vec2(1.45,8.1));
  one=min(one,max(abs(p.y-7.1-.44*(p.x+3.5))-1.3,abs(p.x+5.3)-1.8));
  float three=panelBox(p-vec2(3.55,0.),vec2(3.59,8.1));
  three=max(three,p.x+abs(p.y)-13.95);
  three=max(three,min(4.12-p.x,1.71-abs(abs(p.y)-3.29)));
  three=max(three,min(1.07-p.x,3.-abs(p.y)));
  three=max(three,p.x-6.18-abs(p.y));
  return min(one,three);
}
vec3 jersey(vec3 p,int cut,vec3 cloth,vec3 trim,vec3 print){
  float x=abs(p.x),y=p.y+model*3.2,z=p.z;
  float width=14.6-2.6*model+clamp((y-110.)*.24,0.,4.);
  float side=x-width;
  float neck=144.+.2*model-5.5*clamp((z-1.2)/7.6,0.,1.)+.042*min(60.,x*x)-y;
  float hem=p.y-92.+model;
  bool front=z>3.;
  vec3 c=cloth;
  if(cut==0){ // Track jacket: zipped shell, tapered flashes, slit pockets.
    c=mix(c,navy,paint(-side-3.));
    c=mix(c,pearl,paint(12.-x+.34*(140.-y)));
    float streak=y-110.-.92*x;
    c=binding(c,stripe(streak,1.+.145*x));
    c=mix(c,pearl,stripe(streak-1.7-.12*x,.36+.062*x));
    if(front){
      c=mix(c,navy,paint(max(abs(x+.32*(y-103.)-8.)-.63,abs(y-103.)-5.)));
      c=mix(c,print,insignia(vec2(p.x-6.8,y-129.),5.1));
    }
  }else if(cut==1){ // Singlet: contrasting shoulder yoke and side vents.
    c=mix(c,navy,paint(-side-2.7));
    c=binding(c,stripe(side+2.8,1.));
    c=binding(c,paint(max(115.-y,-side-1.3+.27*(y-115.))));
    if(front){
      c=mix(c,print,insignia(vec2(p.x,y-122.),10.));
      c=binding(c,paint(max(abs(y-114.7-.19*p.x)-.87-.07*p.x,x-6.)));
    }
  }else if(cut==3){ // Hoodie: crossed binding, drawcords, kangaroo pocket.
    float pocket=max(abs(y-102.)-7.,x-9.8+.49*(y-102.));
    c=mix(c,cloth*.62,paint(pocket));
    c=binding(c,stripe(pocket,.38)*paint(6.-x));
    c=mix(c,navy,paint(129.+.76*x-y));
    c=binding(c,stripe(y-130.-.76*x,.56));
    if(front){
      c=mix(c,print,insignia(vec2(p.x,y-117.),8.1));
      float cord=max(abs(x-4.35-.08*(133.-y))-.34,abs(y-127.)-6.-step(0.,p.x)*1.8);
      c=mix(c,mix(pearl,trim,step(y,123.)),paint(cord));
    }
  }else if(cut==4){ // Air Shell: offset diagonal storm flap.
    float slash=y-116.-.83*p.x;
    c=mix(c,pearl,paint(-slash));
    c=mix(c,navy,paint(max(side+5.,-slash))*paint(115.-y));
    c=binding(c,stripe(slash-1.,2.1));
    if(front)c=mix(c,navy,insignia(vec2(p.x-6.,y-129.6),5.));
  }else if(cut==5){ // Varsity: contrast sleeves, snaps, collegiate patch.
    c=mix(c,pearl,paint(16.-model*2.-x));
    c=mix(c,navy,paint(hem-4.));
    c=binding(c,stripe(hem-2.3,.6));
    if(front){
      vec2 crest=vec2(p.x-7.,y-125.);
      c=binding(c,insignia(crest+vec2(-.5,.65),8.5));
      c=mix(c,print,insignia(crest,7.6));
      c=mix(c,navy,paint(x-1.4));
      c=mix(c,pearl,paint(length(vec2(x,mod(y,6.)-3.))-.73));
      c=mix(c,print,paint(max(abs(x+.29*(y-104.)-8.)-.6,abs(y-104.)-4.)));
    }
  }else if(cut==6){ // Speed Suit: paired arrowheads taper into the waist.
    c=mix(navy,cloth,paint(-side-.7));
    float wing=y-124.-.63*x;
    c=binding(c,paint(max(abs(wing)-3.7,x-13.-.22*(y-116.))));
    c=mix(c,pearl,paint(max(abs(wing-3.5)-.13*x,x-12.)));
    c=binding(c,paint(max(abs(x-9.-.22*(y-110.))-.092*(y-99.),y-130.)));
    c=mix(c,pearl,paint(max(side+.3,abs(y-115.)-16.))*paint(-side-2.5));
    if(front)c=mix(c,pearl,insignia(vec2(p.x,y-114.7),7.2));
  }else if(cut==7){ // Pit Crew: wraparound sash and racing checks.
    float sash=y-120.-.19*p.x;
    c=mix(c,pearl,paint(-sash-3.6));
    c=binding(c,stripe(sash,2.2));
    c=mix(c,navy,stripe(sash-2.7,.63));
    if(front){
      c=mix(c,navy,insignia(vec2(p.x,y-130.),6.));
      c=mix(c,print,checks(vec2(p.x,y-110.),1.7));
    }
  }else if(cut==8){ // Court Jersey: bound armholes, twin tape, varsity 13.
    float panel=side+2.5;
    c=mix(c,cloth*.57,paint(-panel));
    c=binding(c,stripe(abs(panel)-.96,.44));
    vec2 num=vec2(p.x,y-115.9);
    float d=court(num);
    c=mix(c,navy,paint(d+.44));
    reflectivePrint=paint(d);
    c=mix(c,print,reflectivePrint);
    c=binding(c,insignia(vec2(p.x,y-130.9),5.2));
    c=mix(c,print,checks(vec2(p.x,y-103.9),1.51));
  }
  if(front&&(cut==0||cut==4)){
    c=mix(c,navy,paint(x-.82));
    c=mix(c,pearl,paint(x-.18));
    c=binding(c,paint(max(x-.61,abs(y-132.)-2.3)));
  }
  if(z<0.&&cut!=8){
    c=mix(c,cut==4||cut==7?navy:print,insignia(vec2(-p.x,y-129.4),7.7));
  }
  c=binding(c,paint(max(neck-1.58,x-10.1)));
  return binding(c,paint(hem-.82));
}

vec3 sleeve(vec3 p,int cut,vec3 cloth){
  float y=p.y-85.,d=y+.53*p.z;
  vec3 c=cut==5||cut==0?pearl:cut==6?navy:cloth;
  if(cut==6||cut==4){
    c=binding(c,stripe(d-12.,1.)*paint(abs(p.z+2.)-6.));
    c=mix(c,pearl,paint(max(abs(p.z+2.)-.09*(y-4.),y-27.)));
  }else if(cut==0){
    c=mix(c,cloth,stripe(d-17.,4.7));
    c=binding(c,stripe(d-12.,1.1));
  }else if(cut==3){
    c=binding(c,stripe(y-26.,2.4));
    c=mix(c,pearl,insignia(vec2(sign(p.x)*p.z,y-17.),4.5));
  }
  c=mix(c,navy,paint(y-5.2));
  return binding(c,stripe(abs(y-2.5)-1.2,.46));
}
vec3 lower(vec3 p,int cut,vec3 cloth,vec3 trim,vec3 print){
  float x=abs(p.x),y=p.y;
  // Unroll a side strip along the outer thigh, knee and calf.
  float axis=mix(17.4-.102*(y-7.),12.2-.039*(y-7.),model);
  float rail=p.z+clamp(5.9-.115*y,-1.8,4.5);
  float outer=paint(axis-x);
  float edge=abs(rail);
  float hem=y-65.-model-2.4*smoothstep(14.,21.,x);
  vec3 c=cloth;
  if(cut==0){ // Tights
    c=mix(navy,cloth,paint(edge-4.-.13*abs(y-51.))*outer);
    c=binding(c,stripe(edge-3.-.13*abs(y-51.),.53)*outer);
    c=mix(c,pearl,paint(max(abs(y-32.+.52*rail)-1.,axis-x)));
  }else if(cut==1){ // Shorts
    float flash=y-75.-1.23*rail;
    c=mix(navy,cloth,outer);
    c=mix(c,pearl,stripe(flash,2.8)*outer);
    c=binding(c,stripe(flash-3.,1.5)*outer);
    c=binding(c,paint(hem-1.5));
  }else if(cut==2){ // Jogger
    float panel=edge-4.-.084*abs(y-50.);
    c=mix(c,navy,paint(panel)*outer);
    c=binding(c,stripe(panel+1.,.61)*outer);
    c=mix(c,pearl,checks(vec2(p.x-sign(p.x)*axis,y-28.),.94));
    c=mix(c,navy,paint(y-24.));
  }else if(cut==4){ // Cargo pocket, flap, tabs and shin darts.
    c=mix(c,navy,paint(edge-5.)*outer);
    float pocket=panelBox(vec2(rail,y-74.),vec2(6.,6.8));
    c=mix(c,cloth*.72,paint(pocket)*outer);
    c=mix(c,print,stripe(pocket,.27)*outer);
    c=binding(c,stripe(y-77.-.25*edge,1.)*paint(pocket)*outer);
    c=binding(c,stripe(y-34.-.69*rail,1.3)*outer);
  }else if(cut==5||cut==7){ // Compression and Capri
    float wave=rail-2.7+abs(y-70.)*.43;
    // Keep the dark Capri base and white knee flash. The outer panel
    // follows the selected fabric beneath the continuous accent tape.
    c=navy;
    if(cut==7){
      float panel=edge-3.4-.075*abs(y-51.);
      c=mix(c,cloth,paint(panel)*outer);
    }
    c=binding(c,paint(abs(wave)-1.55)*outer);
    c=mix(c,cut==7?pearl:cloth,paint(abs(y-48.+1.04*rail)-2.45)*outer);
    c=binding(c,stripe(y-(cut==7?38.5:23.),1.));
    print=trim;
  }else if(cut==6){ // Basketball
    c=mix(c,navy,paint(edge-5.6)*outer);
    c=binding(c,stripe(edge-2.4,.91)*outer);
    c=mix(c,pearl,stripe(hem-2.9,1.));
    c=binding(c,paint(hem-1.5));
  }
  if(p.x<0.&&p.z>4.)c=mix(c,print,insignia(vec2(p.x+9.6,y-77.),5.2));
  return mix(c,navy,stripe(y-90.5,.71));
}
// Undo each last's turnout, ankle offset and scale from shoes.py.
// The mirrored feet share a lateral axis and a heel-to-toe axis in cm.
vec2 shoeAxes(vec3 p){
  vec2 q=vec2(abs(p.x),p.z)-mix(vec2(17.36,-5.33),vec2(12.24,-3.8),model);
  vec2 axis=mix(vec2(.328,.945),vec2(.194,.981),model);
  return vec2(dot(q,vec2(axis.y,-axis.x)),dot(q,axis))/(1.-.046*model);
}
vec3 footwear(vec3 p,int cut,vec3 cloth,vec3 trim){
  bool lace=shoePart==244,foam=shoePart==190,panel=shoePart==22;
  bool rubber=shoePart==9;
  float y=p.y;
  if(y>10.8){
    bool high=cut==2||cut==4||cut==6;
    vec3 sock=cut==5?navy:pearl;
    if(high&&y<(cut==6?16.:14.))sock=cut==2?cloth:navy;
    if(panel)return navy;
    if(!lace)return trim;
    if(high)sock=binding(sock,stripe(y-(cut==6?14.9:13.),.43));
    return sock;
  }
  vec3 shell=pearl,rail=navy,cap=vec3(.64,.78,.93),stitch=trim;
  if(cut==1){rail=cloth;cap=pearl;stitch=navy;}
  if(cut==2){shell=cloth;rail=navy;cap=trim;}
  if(cut==3){shell=pearl;rail=trim;cap=cloth;stitch=navy;}
  if(cut==4){shell=navy;rail=cloth;cap=vec3(.25,.32,.4);}
  if(cut==5){shell=trim;rail=navy;cap=pearl;stitch=cloth;}
  if(cut==6){shell=pearl;rail=cloth;cap=navy;stitch=trim;}
  if(rubber)return cut==3||cut==6?trim:navy;
  if(panel)return rail;
  if(foam)return cap;
  if(!lace)return stitch;
  if(y<.1+.67*model)return cut==4?navy:pearl;
  float sweep=shoeAxes(p).y-.53*y;
  if(cut==4||cut==6)shell=binding(shell,stripe(abs(sweep-11.)-1.74,.61));
  return shell;
}
// Marks use the undistorted face in centimetres, so they turn with the
// cheeks and stay put through a blink. Fade details below a pixel.
vec3 complexion(vec3 skin,int face){
  vec2 p=vec2(local.x,local.y-mix(1.5737,1.5344,model))*100.;
  float x=abs(p.x),y=p.y;
  if(face==3){
    vec2 g=p+vec2(.31*y,.16*p.x);
    vec2 cell=floor(g);
    vec2 offset=fract(vec2(cell.x*.73+cell.y*.31,cell.x*.24-cell.y*.79));
    float size=.072+.093*offset.x;
    float spot=paint(length(fract(g)-(.24+.52*offset))-size);
    float cheek=1.-smoothstep(.48,1.,length(vec2(x-3.1,y*1.9+4.8))*.30);
    return skin*(1.-.49*spot*cheek*(1.-smoothstep(.09,.24,aaWidth)));
  }
  if(face==6){
    float mark=paint(length(p-vec2(4.24,-2.16))-.215);
    return skin*(1.-.81*mark*(1.-smoothstep(.12,.34,aaWidth)));
  }
  if(face==8){
    // Paired track stripes on one cheek follow the selected kit colour.
    float line=p.y-.4*p.x+4.68;
    float ends=paint(abs(p.x-4.38)-.93);
    float mark=max(paint(abs(line)-.23),paint(abs(line+.64)-.12));
    return mix(skin,accentColor,.94*mark*ends*(1.-smoothstep(.15,.55,aaWidth)));
  }
  return skin;
}
void main(){
#ifdef MAP_VIEW
 if(mapShadow){
   float alpha=mix(.37,.17,smoothstep(.02,1.58,mapHeight));
   pixel=vec4(vec3(.026,.079,.14)*alpha,alpha);
   return;
 }
 vec3 L=normalize(mapSun);
 vec3 mapUp=vec3(0.,target.yz);
#else
 vec3 L=normalize(vec3(-.72,.69,.75));
#endif
 vec3 N=normalize(n),V=normalize(eye);
 if(dot(N,V)<0.) N=-N;
 vec3 H=normalize(V+L);
 float facing=clamp(dot(N,V),0.,1.);
 float lit=dot(N,L);
 float aa=clamp(fwidth(lit),.012,.12);
 float band=smoothstep(.15-aa,.15+aa,lit);
 float high=smoothstep(.75-aa,.75+aa,lit);
 float shadow=1.-smoothstep(-.32-aa,-.32+aa,lit);
 vec3 ink=vec3(.018,.014,.078);
 vec3 amber=vec3(1.,.51,.07),aqua=vec3(.06,.76,1.);
 vec3 edge=mix(tag==2?vec3(.18,.44,1.):amber,aqua,step(0.,N.x));
 float key=1.-smoothstep(.085,.19,facing);
 float rim=(1.-smoothstep(.20,.32,facing))*smoothstep(.2,.48,abs(N.x));
 float spec=pow(max(0.,dot(H,N)),23.);
 vec3 a=base;
 // Keep the original Team Shirt, Race Split and Sprint flats per item.
 bool textile=tag==2||tag==3;
 aaWidth=clamp(.49*max(length(dFdx(local)),length(dFdy(local)))*100.,.025,.85);
 if(outfit.w>0.&&tag>=1&&tag<=3){
   vec3 p=local*100.;
   int top=int(outfit.x),legs=int(outfit.y),shoe=int(outfit.z);
   bool bright=fabricColor.r>.78;
   vec3 cloth=bright?fabricColor*.8:fabricColor;
   vec3 print=bright?navy:pearl;
   vec3 trim=accentColor;
   // Both calves extend past 21 cm from the centre. The closest finger
   // below 72 cm lies outside 22 cm on both bind meshes.
   bool leg=tag==1&&p.y<72.&&abs(p.x)<22.;
   bool arm=tag==1&&p.y>85.&&p.y<128.;
   if(tag==3){
     if(shoe!=0)a=footwear(p,shoe,cloth,trim);
   }else if(tag==2){
     if(p.y>91.5-model){
       if(top!=2)a=jersey(p,top,cloth,trim,print);
     }else if(legs!=3)a=lower(p,legs,cloth,trim,print);
   }else if(arm&&(top==0||top==3||top==4||top==5||top==6)){
     textile=true;
     a=sleeve(p,top,cloth);
   }else if(leg&&(legs==0||legs==2||legs==4||legs==5||(legs==7&&p.y>=37.))){
     textile=true;
     a=lower(p,legs,cloth,trim,print);
   }
 }
 if(tag==1&&features.y>=3.&&local.z>.08&&local.y>1.405){
   a=complexion(a,int(features.y));
 }
 float covered=0.;
 if(tag==9&&closing>0.){
    float eyeY=mix(1.57316,1.53495,model);
    float lid=mix(.006,-.007,closing)-.003*smoothstep(.004,.016,abs(abs(local.x)-.033));
    covered=smoothstep(lid-.0007,lid+.0007,local.y-eyeY);
    vec3 lidColor=skinColor.r>0.?skinColor:mix(vec3(.74,.41,.25),vec3(.66,.34,.22),model);
    a=mix(a,lidColor,covered);
 }
 // Preserve midtones on lighter palettes under the two bright toon bands.
 if((tag==1&&!textile)||covered>0.){
   float tone=smoothstep(.72,1.,skinColor.r)*(tag==1?1.:covered);
   a*=mix(vec3(1.),vec3(.858,.858,.88),tone);
 }
#ifdef MAP_VIEW
 // Keep the sun in world space. A broad, viewer-side reflection from
 // the glass streets also lights vertical faces when the sun is behind
 // the runner. Apply the light to the selected colours, not the canvas.
 float hemisphere=.5+.5*dot(N,mapUp);
 float light=clamp(.17+.83*lit,0.,1.);
 vec3 windowLight=normalize(vec3(.68*L.x,.36,.91));
 float fill=smoothstep(-.32,.97,dot(N,windowLight));
 vec3 bounce=mix(vec3(.63,.62,.56),vec3(.91,.99,1.12),hemisphere);
 vec3 art=a*(bounce+vec3(.66,.57,.44)*light+vec3(.49,.39,.33)*fill*(1.-.68*light));
 // Bright sky reflected in the jersey weave, hair and curved shoulders.
 float sheen=pow(max(0.,dot(N,normalize(windowLight+V))),9.);
 float skyLight=hemisphere*(.32+.68*hemisphere);
 art+=vec3(.058,.136,.208)*skyLight*(textile?1.:.43);
 art+=vec3(.24,.25,.29)*(spec*.88+sheen*(textile?.42:.24));
 art+=vec3(.22,.154,.095)*pow(light,4.)*(textile?.66:1.);
 art=mix(art,a+.09,.44*reflectivePrint);
 // The original, fully patterned kit supplies the emissive colour.
 // Brighten the existing weave, crest and shoe panels within the mesh.
 vec3 night=art;
 if(textile){
   float peak=max(a.r,max(a.g,a.b));
   vec3 tint=a/max(peak,.10);
   float emission=smoothstep(.02,.55,peak);
   float gloss=.15*sheen+.09*spec+.15*pow(1.-facing,2.);
   float gain=.20+.38*emission+.18*reflectivePrint+gloss;
   night=art*.86+tint*gain;
 }else{
   float skinLight=tag==1?1.:covered;
   night=art*mix(vec3(.72,.86,1.02),vec3(.99,.95,.98),skinLight);
   night+=vec3(.026,.045,.066)*(.54+.46*hemisphere);
   night+=vec3(.03,.13,.23)*(sheen+spec*.5+skyLight*.36);
 }
 art=mix(art,night,mapNight);
 // Roll off sunlit whites while retaining differences in the light kits.
 vec3 highlights=max(art-.78,vec3(0.));
 art=min(art,vec3(.78))+.22*highlights/(highlights+.22);
 art*=mix(.72,1.,smoothstep(.0,.11,mapHeight));
 key=0.;
#else
 vec3 dark=a*vec3(.54,.31,.63)+vec3(.046,.014,.09);
 vec3 sun=a*vec3(1.15,.99,.96)+vec3(.047,.018,.02);
 vec3 art=mix(dark,sun,band);
 art=mix(art,ink,.44*shadow);
 art+=high*(a*vec3(.17,.24,.22)+vec3(.054,.048,.036));
 float lum=dot(a,vec3(.22,.71,.07));
 if(textile){
    art+=vec3(.009,.058,.116)*band+vec3(.054,.077,.131)*high;
    if(lum>.36)art=mix(art,a*(.68+.46*band),.52);
 }
 if(tag==5){
    art=mix(ink,a*vec3(1.03,.82,.83),band);
    art+=vec3(.17,.098,.116)*high;
 }
 vec3 real=a*(vec3(.37,.32,.39)+max(0.,lit)*vec3(.86,.78,.70));
 float tone=tag==1&&!textile?.18:.12;
 art=mix(art,real,tone);
 art+=edge*rim*(.52+.25*high);
 art+=vec3(.29,.26,.23)*smoothstep(.46,.51,spec)*(.2+.53*lum);
 vec2 grid=mat2(.866,.5,-.5,.866)*gl_FragCoord.xy/6.;
 float spots=1.-smoothstep(.019,.169,length(fract(grid)-.5)-.20*(1.-band)-.055*shadow);
 // At phone scale the six-pixel screen can bury facial features.
 // Keep the print on the kit and a quieter pattern in skin shadows.
 float skin=tag==1&&!textile?1.:covered;
 float skinInk=.16*(1.-smoothstep(-.30,.15,lit));
 art=mix(art,ink,spots*mix(.43,skinInk,skin));
 // Reflective jersey ink remains legible where the cel bands meet.
 art=mix(art,a,.64*reflectivePrint);
 art=mix(art,ink,key*.94);
#endif
 if(tag==4||tag==9||tag==10)art=mix(art,a,.63*(1.-covered));
 if(tag==8)art=vec3(.98,.5,.024)+vec3(.1,.39,.29)*step(.3,lit)+vec3(.18,.21,.6)*step(.5,spec);
 if(tag==7){
    // Mirrored shield. Reflected skyline, horizon and vertical softbox
    // move across the glass with the viewer, anchored in world space.
    vec3 R=reflect(-V,N);
    float violet=step(.5,base.r);
    float y=(local.y-mix(1.5737,1.5344,violet))*32.;
    float x=atan(R.x,R.z);
#ifdef MAP_VIEW
    float sky=dot(R,mapUp)+.28*y-.045;
#else
    float sky=R.y+.28*y-.045;
#endif
    vec3 neon=mix(vec3(.015,.74,1.),vec3(1.,.04,.63),violet);
    vec3 deep=mix(vec3(.015,.08,.56),vec3(.39,.008,.59),violet);
    vec3 light=mix(vec3(.68,1.,1.),vec3(1.,.7,.98),violet);
    float orbit=cos(x*3.+1.45);
    float glow=pow(max(0.,orbit),4.);
    float strip=pow(max(0.,orbit),42.);
    float horizon=exp(-abs(sky+.11)*13.);
    float u=fract(x*9.);
    float line=.055+.19*fract(sin(floor(x*9.)*5.72)*41.3);
    float city=(1.-smoothstep(line-.02,line+.02,sky)) * smoothstep(-.12,-.06,sky);
    art=mix(deep,neon,.88*smoothstep(-.46,.48,sky));
    art*=.36+.48*glow+.21*sky+.14*cos(x*9.);
    art+=neon*(.45*horizon+.51*glow+.33*smoothstep(.35,.76,sky));
    art=mix(art,deep*.26,.38*city);
    art+=light*city*step(.74,u)*step(.77,fract(sky*29.))*.31;
    art+=light*(.28*strip+.57*strip*smoothstep(-.24,.26,sky)+.84*spec);
    art+=light*.84*step(.988,cos(6.*x+1.55))*smoothstep(.15,.43,sky);
    art+=neon*.43*step(.965,cos(6.*x+1.55))*smoothstep(-.6,.15,sky);
    art=mix(art,ink,.82*key);
 }
 pixel=vec4(clamp(art,0.,1.),1.);
#ifdef STADIUM
 // Keep the near shoulder legible underneath the stadium lights.
 pixel.rgb+=vec3(.08,.39,.57)*rim+.027*vec3(.12,.7,1.);
 if(ghost){
   vec3 ice=mix(vec3(.015,.19,.61),vec3(.09,.71,.96),clamp(.41+.49*lit,0.,1.));
   // Keep the cyan highlight inside the silhouette. The old additive
   // white rim disappeared into the sky, especially on the trailing arm.
   vec3 glow=ice+.28*pixel.rgb+aqua*.18*(1.-facing);
   // Below the knee the backdrop is usually the dark track. Anchor
   // the bright edge to the moving limb and leave reflections alone.
   float calf=tag==1&&abs(local.x)<.22 ? 1.-smoothstep(.26,.44,local.y) : 0.;
   float low=step(.75,opacity)*(tag==3 ? 1. : calf);
   vec3 outline=mix(vec3(.015,.16,.53),vec3(.44,.97,1.),low);
   pixel.rgb=mix(outline,glow,smoothstep(.09,.42,facing));
 }
 // Restrict tread to the rubber in the direct pass. Keep the silhouette,
 // reflected light and each runner's own palette under the raised pads.
 if(tag==3 && shoePart==9 && opacity>.75 && soleDown>.36){
   vec2 foot=shoeAxes(local*100.);
   float arc=.055*foot.x*foot.x;
   float heel=max(abs(foot.x)-3.15,abs(foot.y+2.)-3.1+arc);
   float forefoot=max(abs(foot.x)-4.55,abs(foot.y-12.)-7.3+arc);
   // Two broad curved flex grooves across the ball of the foot.
   float groove=.82-abs(abs(foot.y+arc-13.)-2.);
   float pads=paint(max(min(heel,forefoot),groove));
   float coverage=smoothstep(.36,.82,soleDown)*smoothstep(.23,.55,facing);
   coverage*=1.-.65*smoothstep(.5,.85,aaWidth);
   vec3 tread=mix(pixel.rgb*.48,mix(pixel.rgb,pearl,.19),pads);
   pixel.rgb=mix(pixel.rgb,tread,coverage);
 }
 pixel.a=opacity;
#endif
}
