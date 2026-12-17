#version 300 es
precision highp float;
in vec3 n;
in vec3 eye;
in vec3 base;
in vec3 local;
flat in int tag;
uniform float closing;
uniform float model;
out vec4 pixel;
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
 vec3 edge=mix(amber,aqua,step(0.,N.x));
 float key=1.-smoothstep(.085,.19,facing);
 float rim=(1.-smoothstep(.20,.32,facing))*smoothstep(.2,.48,abs(N.x));
 float spec=pow(max(0.,dot(H,N)),23.);
 vec3 a=base;
 float covered=0.;
 if(tag==9&&closing>0.){
    float eyeY=mix(1.57316,1.53495,model);
    float lid=mix(.006,-.007,closing)-.003*smoothstep(.004,.016,abs(abs(local.x)-.033));
    covered=smoothstep(lid-.0007,lid+.0007,local.y-eyeY);
    a=mix(a,mix(vec3(.74,.41,.25),vec3(.66,.34,.22),model),covered);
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
 art=mix(art,ink,spots*.43);
 art=mix(art,ink,key*.94);
 if(tag==4||tag==9||tag==10)art=mix(art,a,.63*(1.-covered));
 if(tag==8)art=vec3(.98,.5,.024)+vec3(.1,.39,.29)*step(.3,lit)+vec3(.18,.21,.6)*step(.5,spec);
 if(tag==7){
    float violet=step(.5,base.r);
    vec3 cyan=mix(vec3(.015,.84,1.),vec3(1.,.019,.72),violet);
    vec3 blue=mix(vec3(.035,.12,.87),vec3(.56,.008,.82),violet);
    float h=local.y-mix(1.5737,1.5344,violet);
    float stripe=N.x+.2*N.z+h*6.;
    float pulse=pow(max(0.,cos(stripe*9.3-.34)),6.);
    art=mix(blue,cyan,smoothstep(-.029,.026,h));
    art*=.31+.64*smoothstep(-.92,.1,-stripe)+pulse*.62;
    art+=vec3(.83,.97,1.)*(smoothstep(.71,.74,pulse)*.35+.91*spec);
    art+=cyan*.67*step(.22,h*12.+.2*stripe);
    art=mix(art,ink,.75*key);
 }
 pixel=vec4(clamp(art,0.,1.),1.);
}
