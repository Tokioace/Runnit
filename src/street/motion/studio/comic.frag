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
#ifdef STADIUM
in float opacity;
uniform bool ghost;
#endif
void main(){
 vec3 N=normalize(n),V=normalize(eye);
 if(dot(N,V)<0.) N=-N;
 vec3 L=normalize(vec3(-.72,.69,.75));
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
 float covered=0.;
 if(tag==9&&closing>0.){
    float eyeY=mix(1.57316,1.53495,model);
    float lid=mix(.006,-.007,closing)-.003*smoothstep(.004,.016,abs(abs(local.x)-.033));
    covered=smoothstep(lid-.0007,lid+.0007,local.y-eyeY);
    vec3 lidColor=skinColor.r>0.?skinColor:mix(vec3(.74,.41,.25),vec3(.66,.34,.22),model);
    a=mix(a,lidColor,covered);
 }
 // Preserve midtones on lighter palettes under the two bright toon bands.
 if(tag==1||covered>0.){
   float tone=smoothstep(.72,1.,skinColor.r)*(tag==1?1.:covered);
   a*=mix(vec3(1.),vec3(.858,.858,.88),tone);
 }
 vec3 dark=a*vec3(.54,.31,.63)+vec3(.046,.014,.09);
 vec3 sun=a*vec3(1.15,.99,.96)+vec3(.047,.018,.02);
 vec3 art=mix(dark,sun,band);
 art=mix(art,ink,.44*shadow);
 art+=high*(a*vec3(.17,.24,.22)+vec3(.054,.048,.036));
 float lum=dot(a,vec3(.22,.71,.07));
 if(tag==2||tag==3){
    art+=vec3(.009,.058,.116)*band+vec3(.054,.077,.131)*high;
    if(lum>.36)art=mix(art,a*(.68+.46*band),.52);
 }
 if(tag==5){
    art=mix(ink,a*vec3(1.03,.82,.83),band);
    art+=vec3(.17,.098,.116)*high;
 }
 vec3 real=a*(vec3(.37,.32,.39)+max(0.,lit)*vec3(.86,.78,.70));
 float tone=tag==1?.18:.12;
 art=mix(art,real,tone);
 art+=edge*rim*(.52+.25*high);
 art+=vec3(.29,.26,.23)*smoothstep(.46,.51,spec)*(.2+.53*lum);
 vec2 grid=mat2(.866,.5,-.5,.866)*gl_FragCoord.xy/6.;
 float spots=1.-smoothstep(.019,.169,length(fract(grid)-.5)-.20*(1.-band)-.055*shadow);
 // At phone scale the six-pixel screen can bury facial features.
 // Keep the print on the kit and a quieter pattern in skin shadows.
 float skin=tag==1?1.:covered;
 float skinInk=.16*(1.-smoothstep(-.30,.15,lit));
 art=mix(art,ink,spots*mix(.43,skinInk,skin));
 art=mix(art,ink,key*.94);
 if(tag==4||tag==9||tag==10)art=mix(art,a,.63*(1.-covered));
 if(tag==8)art=vec3(.98,.5,.024)+vec3(.1,.39,.29)*step(.3,lit)+vec3(.18,.21,.6)*step(.5,spec);
 if(tag==7){
    // Mirrored shield. Reflected skyline, horizon and vertical softbox
    // move across the glass with the viewer, anchored in world space.
    vec3 R=reflect(-V,N);
    float violet=step(.5,base.r);
    float y=(local.y-mix(1.5737,1.5344,violet))*32.;
    float x=atan(R.x,R.z);
    float sky=R.y+.28*y-.045;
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
   pixel.rgb=ice+.34*pixel.rgb+vec3(.8,1.,1.)*pow(1.-facing,1.8);
 }
 pixel.a=opacity;
#endif
}
