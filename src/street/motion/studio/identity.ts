import {faceFit} from './faceFit.ts';

// RCB2 has one immutable vertex/index buffer per athlete. The optical
// panels and hair locks are regular, disconnected grids. Retarget those
// grids in bind space so the same profile follows the original rig in all
// cameras. The asset hashes in comicModel and grid tests pin these ranges.
const definitions=/* glsl */`
uniform highp vec4 features; // hair, face, build, accessory
#ifndef TEAM_REPLAY
uniform float welcome;
#endif
const float circle=6.28318530718;
mat2 arc(float angle){
  float c=cos(angle),s=sin(angle);
  return mat2(c,s,-s,c);
}

// The RCB2 hair cap stays attached to the forehead in every style.
// Map each complete tube to one strand. An unused tube is clipped as
// a whole to avoid stretching any triangle across two different locks.
bool strandGrid(int k,out int lock,out vec2 uv){
  int width=9,rows=9,offset;
  if(model<.5){
    if(k>=62503&&k<63880){offset=k-62503;lock=offset/81;}
    else if(k>=66400&&k<71584){offset=k-66400;lock=17+offset/81;}
    else return false;
  }else{
    width=7;rows=30;
    if(k>=63318&&k<65418){offset=k-63318;lock=offset/210;}
    else if(k>=68603&&k<70703){offset=k-68603;lock=10+offset/210;}
    else if(k>=74924&&k<76604){offset=k-74924;lock=20+offset/210;}
    else if(k>=81252&&k<82932){offset=k-81252;lock=28+offset/210;}
    else return false;
  }
  uv=vec2(float((offset/width)%rows)/float(rows-1),circle*float(offset%width)/float(width));
  return true;
}

bool haircut(inout vec3 p,inout vec3 normal,inout vec3 dye){
  int hair=int(features.x+.5);
  if((model<.5&&hair==0)||(model>.5&&hair==5))return true;
  float top=mix(1.6844,1.6414,model);
  vec3 crown=vec3(0.,top-.088,.0412);
  if(gl_VertexID<(model<.5?62503:63318)){
    // A soft directional ridge breaks up the short trim. The buzz cut
    // keeps the original uninflated crown and hugs the hairline.
    if(hair==3){
      float w=smoothstep(top-.09,top-.005,p.y);
      p.y+=w*(.013+.004*sin(230.*p.x+31.*p.z));
      p.z-=.012*w;
    }
    return true;
  }
  if(hair==4)return false;
  int lock;vec2 uv;
  if(!strandGrid(gl_VertexID,lock,uv))return false;
  float u=uv.x,a=uv.y,i=float(lock);
  vec3 hairBase=hairColor.r>0.?hairColor:mix(vec3(.18,.11,.14),vec3(.33,.15,.11),model);
  dye=hairBase*(.72+.22*sin(i*4.13)+.15*sin(a))+.018;
  if(hair==7){
    // Two coiled buns. Each bundle is a set of closed loops with
    // progressively smaller rings toward the top of the coil.
    if(lock>=28)return false;
    float side=lock%2==0?1.:-1.;
    float layer=floor(i*.5)/13.,phi=circle*u+layer;
    vec3 radial=vec3(cos(phi),0.,sin(phi));
    normal=cos(a)*radial+vec3(0.,sin(a),0.);
    p=vec3(.068*side,top-.041+.075*layer,.016)
      +(.013+.026*sin(layer*3.14159))*radial+.012*normal;
    if(layer<.2)dye=accentColor;
    return true;
  }
  if(hair==8){
    // A graduated central crest swept backwards from the brow.
    if(lock>=30)return false;
    float row=floor(i/3.)/9.,phi=1.16-2.23*row;
    float offset=mod(i,3.)-1.;
    vec3 root=vec3(0.,cos(phi),sin(phi));
    vec3 along=vec3(0.,-root.z,root.y);
    normal=cos(a)*along+vec3(sin(a),0.,0.);
    float lift=.055+.052*sin(3.14159*(row*.78+.23))-.011*abs(offset);
    p=crown+root*(.081+u*lift)+vec3(.016*offset,0.,-.044*u*u)
      +.020*(1.-smoothstep(.32,1.,u))*normal;
    return true;
  }
  if(hair==9){
    // Layered waves wrap behind the ears and curve back under the jaw.
    if(lock>=36)return false;
    float phi=1.03+4.22*mod(i,18.)/17.+.08*floor(i/18.);
    float tilt=.26+1.24*smoothstep(0.,.66,u);
    vec3 radial=vec3(sin(phi),0.,cos(phi));
    vec3 across=vec3(radial.z,0.,-radial.x);
    vec3 outward=sin(tilt)*radial+vec3(0.,cos(tilt),0.);
    normal=cos(a)*outward+sin(a)*across;
    float wave=.007*sin(u*12.+.73*i);
    float drop=smoothstep(.57,1.,u);
    p=crown+outward*(.090+.009*floor(i/18.)+wave-.014*drop)
      +vec3(0.,-(.112+.018*sin(i*3.3))*drop,0.)
      +(.022*(1.-smoothstep(.79,1.,u)))*normal;
    return true;
  }
  if(hair==1||hair==0){
    // A staggered crown of curls or swept locks. Every root starts
    // below the scalp. The shorter peripheral tier clears the temples.
    float tier=floor(i/12.);
    float phi=circle*(i+.39*tier)/12.;
    vec3 axis=vec3(sin(phi),0.,cos(phi)),across=vec3(axis.z,0.,-axis.x);
    float row=.17+.40*tier+.083*sin(i*2.1);
    vec3 outward=sin(row)*axis+vec3(0.,cos(row),0.);
    vec3 along=normalize(cross(outward,across));
    vec3 root=crown+outward*vec3(.077,.087,.091);
    if(lock>=36)return false;
    if(hair==1){
      float twist=u*circle*1.35+i;
      vec3 curl=cos(twist)*across+sin(twist)*along;
      normal=normalize(cos(a)*outward+sin(a)*curl);
      float lift=sin(3.14159*u);
      p=root+outward*(.035+.008*sin(i))*lift+
        .011*curl+.015*normal+across*(.025*u-.012);
    }else{
      // Separate the tips and turn them back over the head.
      vec3 sweep=normalize(outward+vec3(.25,.37,-.78));
      vec3 b=normalize(cross(sweep,across));
      normal=cos(a)*b+sin(a)*cross(b,sweep);
      p=root+(.047+.012*cos(i))*u*sweep+.016*sin(3.14159*u)*outward+
        .021*(1.-smoothstep(.29,1.,u))*normal;
    }
    return true;
  }
  if(hair==5&&lock>=27&&lock<31){
    // Paired temple braids on Zak. Zoe uses the authored braids.
    float side=lock%2==0?1.:-1.;
    float lengthScale=lock>=29?.062:.112;
    vec3 axis=vec3(.52*side,0.,.85);
    normal=cos(a)*axis+sin(a)*vec3(.85,0.,-.52*side);
    p=vec3(.047*side,top-.043,.116)+
      vec3(.039*side*u,-u*lengthScale,-.01*u)+
      axis*(.023*sin(u*3.14159))+
      (.009+.002*cos(25.13*u))*(1.-smoothstep(.8,1.,u))*normal;
    if(u>.68&&u<.8)dye=vec3(.96,.64,.14);
    return true;
  }
  if(lock>=12||hair==3){
    // The crown combs towards the fastening point. Follow the oval
    // skull in two directions to keep the roots and tips under the cap.
    float comb=i-(hair==3?0.:12.);
    if(comb>=15.)return false;
    float t=(comb-7.)/7.;
    float tilt=mix(1.19-.35*abs(t),-.87,u);
    float lift=sin(3.14159*u);
    float skew=1.03*t*(1.-.69*u*u)+.12*lift;
    vec3 direction=vec3(sin(skew),cos(skew)*cos(tilt),cos(skew)*sin(tilt));
    vec3 across=vec3(cos(skew),-sin(skew)*cos(tilt),-sin(skew)*sin(tilt));
    normal=cos(a)*direction+sin(a)*across;
    float r=(hair==3?.014:.008)+.002*sin(2.5*i);
    p=crown+vec3(.089,.102,.106)*direction+
      direction*(hair==3?.012:.0)*lift+lift*r*normal;
    return true;
  }
  float phase=circle*i/12.;
  if(hair==6){
    // Coiled knot above the occiput with a tapered leading edge.
    float turn=u*circle+phase*.18;
    vec3 axis=vec3(sin(turn),0.,cos(turn));
    normal=cos(a)*axis+vec3(0.,sin(a),0.);
    p=vec3(0.,top+.017,-.007)+(.033+.006*sin(phase))*axis+
      vec3(0.,.019*cos(phase),0.)+.013*normal;
    return true;
  }
  // Ponytail or high plaits. A diagonal sweep clears the moving shoulder.
  float braid=hair==5?1.:0.;
  float angle=phase+u*mix(.37,2.2,braid);
  float span=.018+mix(.018,.036,braid)*sin(u*3.14159);
  vec3 spread=vec3(sin(angle),cos(angle)*(1.-u),cos(angle)*u);
  vec3 right=vec3(1.,0.,0.);
  vec3 back=normalize(vec3(0.,1.-u,-u));
  normal=cos(a)*right+sin(a)*back;
  p=vec3(-.036*u*u,top-.009+.029*sin(3.14159*u)-.377*u*u,
         -.019-.185*sin(u*1.9))+span*spread+
    (1.-smoothstep(.81,1.,u))*(.013+.003*braid*cos(u*31.42))*normal;
  if(braid>.5&&lock%3==1&&u>.69&&u<.82)dye=vec3(.96,.64,.14);
  return true;
}

bool accessory(inout vec3 p,inout vec3 normal,inout vec3 dye,inout int part){
  int choice=int(features.w+.5);
  if(part==8)return choice==4||choice==0||choice>=6;
  if(choice==1)return false;
  float eyeLine=mix(1.5737,1.5344,model);
  if(choice==5){
    // A slimmer mirrored shield with the original curved nose bridge.
    p.y=eyeLine+(p.y-eyeLine)*.68;
    p.z+=.002;
    if(part==6&&rgb.r<.8)dye=mix(vec3(.038,.024,.12),accentColor,.44);
    return true;
  }
  if(choice!=2&&choice!=3&&choice!=4)return true;
  int k=gl_VertexID;
  // RCB2 style 0 is a 61 x 11 optical sheet and two 65 x 9 rim grids.
  // Reuse them to wrap the brow, cover the ears, or form two gold hoops.
  if(k<671){
    if(choice==4)return false;
    float u=float(k/11)/60.,v=float(k%11)/10.;
    if(choice==2){
      float phi=circle*u;
      normal=vec3(sin(phi),0.,cos(phi));
      p=vec3(0.,eyeLine+.032+.032*v,.043)+vec3(.095,.0,.112)*normal;
      dye=(v<.15||v>.85)?vec3(.045,.06,.14):accentColor;
    }else{
      float phi=3.14159*u;
      normal=vec3(cos(phi),sin(phi),0.);
      p=vec3(0.,eyeLine-.012,.026+.023*v)+vec3(.105,.156,0.)*normal;
      dye=(v<.15||v>.85)?accentColor:vec3(.048,.056,.13);
    }
    part=6;
    return true;
  }
  if(choice==2||(choice==4&&model>.5))return false;
  int index=k-((k>=2108)?2108:914);
  if(index<0||index>=585)return false;
  float s=k>=2108?1.:-1.;
  float a=circle*float(index/9)/64.,b=circle*float(index%9)/8.;
  if(choice==4){
    vec3 axis=vec3(s*.707,0.,.707);
    vec3 ring=sin(a)*axis+vec3(0.,cos(a),0.);
    normal=cos(b)*ring+sin(b)*vec3(s*.707,0.,-.707);
    p=vec3(.079*s,eyeLine-.053,.046)+.021*ring+.0023*normal;
    part=8;
  }else{
    vec3 ring=vec3(0.,cos(a),sin(a));
    normal=cos(b)*ring+vec3(s*sin(b),0.,0.);
    p=vec3(.096*s,eyeLine-.016,.038)+.021*ring+.021*normal;
    dye=sin(b)>.82?accentColor:vec3(.052,.079,.136);
  }
  return true;
}

${faceFit}
bool identityFit(inout vec3 p,inout vec3 normal,inout vec3 dye,inout int part){
  float eyeLine=mix(1.5737,1.5344,model);
  float jaw=1.-smoothstep(eyeLine-.055,eyeLine-.002,p.y);
  float head=smoothstep(eyeLine-.15,eyeLine-.09,p.y);
  if(part==5)return haircut(p,normal,dye);
  if(part>=6&&part<=8)return accessory(p,normal,dye,part);
  if(part==1||part==4||part==9||part==10){
    if(features.y>=3.){
      if(head>0.)sculpt(p,normal,dye,part,int(features.y),eyeLine);
    }else{
      float shape=features.y==2.?-.104:features.y==0.?.059:0.;
      float rest=model<.5?.059:0.;
      float width=1.+head*(shape-rest)*(.33+.67*jaw);
      p.x*=width;
      normal.x/=width;
      p.z+=.006*(shape-rest)*head*jaw;
    }
  }
  // Increase or reduce the muscle envelope continuously around the
  // original joints. Preserve the glove, grip, finger and foot anchors.
  if(part==1||part==2){
    float build=features.z-1.;
    float torso=smoothstep(.80,1.16,p.y)*(1.-smoothstep(1.31,1.435,p.y));
    float leg=smoothstep(.22,.44,p.y)*(1.-smoothstep(.79,.90,p.y));
    float inner=1.-smoothstep(.13,.23,abs(p.x));
    float width=1.+build*(.081*torso+.055*leg*inner);
    float depth=1.+build*(.093*torso+.078*leg*inner);
    p.x*=width;
    p.z*=depth;
    normal.x/=width;
    normal.z/=depth;
  }
  return true;
}
#ifndef TEAM_REPLAY
void greet(inout vec3 p,inout vec3 normal,int part){
  float y=p.y;
  float above=smoothstep(1.37,1.48,y);
  if(part>=4)above=1.;
  if(above>0.){
    mat2 incline=arc(.09*above);
    p.xy=vec2(0.,1.42)+incline*(p.xy-vec2(0.,1.42));
    normal.xy=incline*normal.xy;
  }
  if(part>2||p.x>-.12||y<.60||y>1.39)return;
  float x=-p.x;
  vec2 shoulder=mix(vec2(-.211,1.321),vec2(-.176,1.286),model);
  vec2 elbow=mix(vec2(-.256,1.032),vec2(-.211,1.035),model);
  float arm=smoothstep(.60,.665,y)*smoothstep(-shoulder.x-.055,-shoulder.x+.069,x);
  if(part==1)arm=(y>.72||x>.214)?1.:0.;
  if(part==2)arm*=smoothstep(1.069,1.14,y);
  mat2 bend=arc(-2.45*(1.-smoothstep(elbow.y-.056,elbow.y+.05,y))*arm);
  p.xy=elbow+bend*(p.xy-elbow);
  normal.xy=bend*normal.xy;
  mat2 lift=arc(-.50*arm);
  p.xy=shoulder+lift*(p.xy-shoulder);
  normal.xy=lift*normal.xy;
}
#endif
`;

// Refit the original hair joints after a change in strand length. The
// generated coils follow the skull. Long tips follow the existing swing
// joint. Preserve both authored weight maps for the two original styles.
const rebind=/* glsl */`
  if(outfit.w>.5&&kind==5.&&features.x!=5.*model){
    i=2;
    j=4;
    t=features.x==9.?0.:1.-smoothstep(1.31,1.48,p.y);
  }
`;

const apply=/* glsl */`
  vec3 dye=vec3(-1.);
  if(outfit.w>.5&&!identityFit(p,n,dye,tag)){
    gl_Position=vec4(0.,0.,2.,1.);
    return;
  }
#ifndef TEAM_REPLAY
  if(welcome>.5){
    greet(p,n,tag);
    p.x+=mix(.068,.046,model);
  }
#endif
`;

export function identityVertex(vertex:string){
  return vertex.replace('// IDENTITY_VERTEX',definitions)
    .replace('// IDENTITY_POSE',rebind)
    .replace('// APPLY_IDENTITY',apply)
    .replace('// IDENTITY_COLOR','if(dye.r>=0.)base=dye;');
}
