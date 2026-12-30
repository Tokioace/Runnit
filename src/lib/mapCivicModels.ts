import type {LandmarkMesh,Vertex} from './mapLandmarkMesh.ts';

const ivory=0xf5ffff,ceramic=0xe6faff,stone=0xafddf4,slate=0x284f94,zinc=0x86bede;
const chrome=0xfcffff,honey=0xffdb79,lagoon=0x13dabc,patina=0x42dbff;
const ink=0x0b2258,blue=0x1048ab,glass=0x0a96ed,ice=0x85ffff;
const sides=[-1,1];

// Work on a vertical wall in metres. A small normal offset separates
// the glazing, painted frame and clock hands even on a sloped site.
function wall(x:number,y:number,nx:number,ny:number){
  return (u:number,z:number,out=.025):Vertex=>[x+ny*u+nx*out,y-nx*u+ny*out,z];
}
type Wall=ReturnType<typeof wall>;

function panel(m:LandmarkMesh,f:Wall,u:number,z:number,w:number,h:number,color:number,glow=0,out=.025){
  const l=u-w/2,r=u+w/2;
  m.quad(f(l,z,out),f(l,z+h,out),f(r,z+h,out),f(r,z,out),color,glow);
}

function arch(m:LandmarkMesh,f:Wall,u:number,z:number,w:number,h:number,color:number,glow:number){
  const r=w/2,shoulder=z+h*.72;
  panel(m,f,u,z,w,h*.72,color,glow);
  m.tri(f(u-r,shoulder),f(u,z+h),f(u+r,shoulder),color,glow);
  m.tri(f(u-r,shoulder),f(u-r*.7,z+h*.91),f(u,z+h),color,glow);
  m.tri(f(u+r,shoulder),f(u,z+h),f(u+r*.7,z+h*.91),color,glow);
}

// Fixed decorative clock, independent of the race clock and local time.
function clock(m:LandmarkMesh,f:Wall,z:number,r:number){
  const at=(a:number,s:number,out:number)=>f(Math.sin(a)*r*s,z+Math.cos(a)*r*s,out);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
    m.quad(at(a,1,.03),at(b,1,.03),at(b,.82,.03),at(a,.82,.03),blue,.13);
    m.tri(f(0,z,.03),at(a,.82,.03),at(b,.82,.03),ivory,.82);
    if(i%3===0)m.tri(at(a-.11,.8,.055),at(a+.11,.8,.055),at(a,.55,.055),ink);
  }
  for(const a of [-1.04,.89]){
    m.tri(at(a-Math.PI/2,.12,.08),at(a,a<0?.46:.7,.08),at(a+Math.PI/2,.12,.08),ink);
  }
}

// Curved cobalt glass inside raised white lamellae. Keep the two
// elliptical ends closed when the camera turns along the nave.
function vault(m:LandmarkMesh,x:number,y:number,z:number,w:number,d:number,h:number,bays:number){
  const at=(u:number,k:number,raised:boolean):Vertex=>{
    const a=k*Math.PI/8;
    const r=raised?1:.91;
    return [x+w*(u-.5),y-.5*d*Math.cos(a)*r,z+h*Math.sin(a)*r];
  };
  const strip=(a:number,b:number,rib:boolean)=>{
    for(let i=0;i<8;i++){
      const color=rib?chrome:[blue,glass,patina,ice,glass,patina,glass,blue][i];
      m.quad(at(a,i,rib),at(b,i,rib),at(b,i+1,rib),at(a,i+1,rib),color,rib?.48:.24);
    }
  };
  const lip=.16/(bays+1);
  strip(0,1,false);
  for(let i=0;i<=bays;i++){
    const u=i*(1-lip)/bays;
    strip(u,u+lip,true);
  }
  for(const u of [0,1]){
    const center:Vertex=[x+w*(u-.5),y,z];
    for(let i=0;i<8;i++){
      m.tri(center,at(u,u?i:i+1,true),at(u,u?i+1:i,true),i%3?glass:patina,.32);
    }
  }
}

// A laminated glass lens. Elliptical sections replace stacked solids,
// avoiding internal caps and keeping all highlights within the height cap.
function lens(m:LandmarkMesh,x:number,y:number,z:number,rx:number,ry:number,h:number,n=12){
  const ring=(i:number,r:number,t:number):Vertex=>[
    x+rx*r*Math.cos(i*2*Math.PI/n),y+ry*r*Math.sin(i*2*Math.PI/n),z+t*h
  ];
  const rings=[[.83,0],[1,.18],[.95,.49],[.68,.78],[.37,.94]];
  const colors=[ice,blue,glass,patina];
  for(let i=0;i<n;i++){
    for(let k=0;k<4;k++){
      const [r,t]=rings[k],[s,v]=rings[k+1];
      m.quad(ring(i,r,t),ring(i+1,r,t),ring(i+1,s,v),ring(i,s,v),
        k>1&&i===n-2?ice:colors[k],k===0?.89:.32+.06*k);
    }
    m.tri(ring(i,.37,.94),ring(i+1,.37,.94),[x,y,z+h],ceramic,.57);
  }
}

// Slim annular balcony with an open centre so the skyline is visible
// through the free-standing parts of the rim.
function halo(m:LandmarkMesh,x:number,y:number,z:number,rx:number,ry:number){
  const at=(i:number,r:number):Vertex=>[x+rx*r*Math.cos(i*Math.PI/8),y+ry*r*Math.sin(i*Math.PI/8),z];
  for(let i=0;i<16;i++)m.quad(at(i,.79),at(i,1),at(i+1,1),at(i+1,.79),chrome,.74);
}

function church(m:LandmarkMesh,chapel:boolean){
  const {width:w,depth:d,height:h}=m;
  const tower=Math.min(w*.24,d*.48),tx=-w*.46+tower/2;
  const left=tx+tower*.33,right=w*(chapel?.46:.32);
  const length=right-left,x=(right+left)/2;
  const depth=d*(chapel?.67:.76),eaves=h*(chapel?.35:.29);
  m.box(x,0,0,length,depth,eaves,ivory);
  m.box(x,0,0,length*1.03,depth*1.08,h*.033,stone);
  m.box(x,0,eaves-h*.022,length*1.04,depth*1.08,h*.022,ceramic);
  vault(m,x,0,eaves,length*1.045,depth*1.16,h*.207,chapel?3:5);
  const end=wall(x+length*.5225,0,1,0);
  const rose=eaves+.057*h,r=Math.min(depth*.112,h*.046);
  for(let i=0;i<10;i++){
    const petal=(k:number)=>end(r*Math.cos(k*Math.PI/5),rose+r*Math.sin(k*Math.PI/5));
    m.tri(end(0,rose),petal(i+1),petal(i),i%2?glass:blue,.56);
  }
  if(chapel){
    for(const i of [-1,0,1])arch(m,wall(right,0,1,0),i*.25*depth,.21*eaves,.115*depth,.6*eaves,glass,.48);
  }else{
    // Low semicircular choir ending under the glass vault.
    m.frustum(right,0,0,.151*w,.298*d,.151*w,.298*d,h*.225,ivory,0,12);
    lens(m,right,0,h*.225,.164*w,.32*d,h*.13,10);
  }
  const count=chapel?3:5,step=length/count;
  for(const side of sides){
    const f=wall(x,side*depth/2,0,side);
    for(let i=0;i<count;i++){
      const u=(i-(count-1)/2)*step;
      arch(m,f,u,.21*eaves,.48*step,.64*eaves,blue,.33);
      panel(m,f,u,.23*eaves,.27*step,.39*eaves,glass,.56,.05);
      panel(m,f,u,.27*eaves,.07*step,.45*eaves,ice,.87,.075);
      // White flying buttresses bend out from the glass.
      if(i+1<count){
        const curve=(k:number,t:number):Vertex=>[
          x+u+step*(.5+t),side*depth*(.51+.105*Math.sin(k*Math.PI/5)),eaves*k/5
        ];
        for(let k=0;k<5;k++)m.quad(curve(k,-.062),curve(k,.062),curve(k+1,.062),curve(k+1,-.062),chrome,.29);
      }
    }
  }
  // Paired belfry openings, bright clock faces and a glass lantern.
  m.box(tx,0,0,tower,tower,h*.668,ceramic);
  m.box(tx,0,0,1.11*tower,1.11*tower,h*.048,stone);
  for(const z of [.365,.54,.652]){
    m.box(tx,0,z*h,1.09*tower,1.09*tower,.018*h,ceramic);
    m.box(tx,0,z*h,1.092*tower,1.092*tower,.007*h,ice,.9);
  }
  for(const side of sides){
    const axial=wall(tx+side*tower/2,0,side,0);
    for(const f of [wall(tx,side*tower/2,0,side),axial]){
      for(const u of [-.173,.173])arch(m,f,u*tower,h*.565,.226*tower,h*.079,ink,.12);
      if(side===1&&f===axial)continue; // nave ridge meets this wall
      if(!chapel)clock(m,f,h*.459,Math.min(.342*tower,.074*h));
      else arch(m,f,0,h*.412,.29*tower,h*.093,glass,.49);
    }
  }
  const door=wall(tx-tower/2,0,-1,0);
  arch(m,door,0,.048*h,tower*.56,h*.155,blue,.08);
  panel(m,door,0,.05*h,tower*.38,h*.094,ink,.1,.05);
  m.box(-.47*w,0,0,.055*w,.77*tower,h*.049,stone);
  m.frustum(tx,0,.67*h,.48*tower,.48*tower,.56*tower,.56*tower,.06*h,blue,.36,10);
  halo(m,tx,0,.735*h,tower*.647,tower*.647);
  lens(m,tx,0,.73*h,tower*.492,tower*.492,.257*h,10);
  for(let i=0;i<4;i++){
    const blade=(j:number,t:number):Vertex=>{
      const a=i*Math.PI/2+.24*j+t;
      const r=tower*(.54+.076*Math.sin(.63*j)-.48*(j/5)**3);
      return [tx+r*Math.cos(a),r*Math.sin(a),(.72+.056*j)*h];
    };
    for(let j=0;j<5;j++)m.quad(blade(j,-.135),blade(j,.135),blade(j+1,.135),blade(j+1,-.135),chrome,.64);
  }
}

function bays(m:LandmarkMesh,f:Wall,width:number,z:number,h:number,cols:number,rows:number){
  const step=width/cols,floor=h/rows;
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    const u=(i-(cols-1)/2)*step,sill=z+(j+.16)*floor;
    const warm=(i*17+j*31+m.seed)%5<2;
    panel(m,f,u,sill,step*.65,floor*.62,warm?honey:blue,warm?.64:.29);
    panel(m,f,u,sill+.47*floor,step*.65,.15*floor,warm?ivory:ice,.51,.055);
  }
}

function townHall(m:LandmarkMesh){
  const {width:w,depth:d,height:h}=m;
  const tower=Math.min(w*.249,d*.512);
  m.box(0,0,0,.938*w,.65*d,.435*h,ivory);
  m.box(0,0,0,.97*w,.68*d,h*.045,stone);
  m.box(0,0,h*.421,.984*w,.702*d,h*.019,ceramic);
  for(const s of sides){
    lens(m,s*.31*w,0,.44*h,.175*w,.355*d,.141*h,10);
    halo(m,s*.31*w,0,.49*h,.187*w,.398*d);
  }
  for(const side of sides){
    bays(m,wall(side*.314*w,.325*d,0,1),.29*w,.051*h,.35*h,4,2);
    bays(m,wall(side*.469*w,0,side,0),.55*d,.05*h,.35*h,3,2);
  }
  bays(m,wall(0,-.325*d,0,-1),.88*w,.05*h,.35*h,10,2);
  m.box(0,.255*d,0,.316*w,.292*d,.502*h,ceramic);
  const f=wall(0,.401*d,0,1);
  for(const i of [-1,0,1])arch(m,f,i*.089*w,h*.047,.065*w,.204*h,blue,.42);
  bays(m,f,.267*w,.27*h,.186*h,3,1);
  for(let i=0;i<3;i++)m.box(0,.43*d,i*.016*h,(.35-i*.018)*w,(.137-i*.036)*d,.016*h,stone);
  vault(m,0,.267*d,.502*h,.364*w,.408*d,.102*h,3);
  m.box(0,0,.428*h,tower,tower,.359*h,blue,.19);
  for(const s of sides){
    const r=Math.min(.423*tower,.093*h);
    clock(m,wall(0,s*tower/2,0,s),h*.69,r);
    clock(m,wall(s*tower/2,0,s,0),h*.69,r);
  }
  m.box(0,0,h*.785,tower*1.1,tower*1.1,h*.025,ceramic);
  lens(m,0,0,.81*h,.59*tower,.59*tower,.19*h,12);
  halo(m,0,0,.824*h,.705*tower,.705*tower);
}

function school(m:LandmarkMesh){
  const {width:w,depth:d,height:h}=m;
  // Two classroom wings around a glazed stairwell and a covered entrance.
  for(const s of sides){
    const x=s*.295*w;
    m.box(x,0,0,.373*w,.753*d,.811*h,ceramic);
    for(let j=0;j<4;j++)m.box(x,0,.262*j*h,.39*w,.78*d,.047*h,j===3?zinc:stone);
    for(const k of sides)bays(m,wall(x,k*.3765*d,0,k),.357*w,.047*h,.754*h,5,3);
    bays(m,wall(s*.4815*w,0,s,0),.7*d,.047*h,.754*h,4,3);
    vault(m,x,0,.833*h,.395*w,.859*d,.118*h,4);
  }
  m.box(0,-.016*d,0,.235*w,.817*d,.942*h,blue,.26);
  for(const i of [-1,0,1])m.box(i*.066*w,.389*d,0,.039*w,.024*d,.92*h,glass,.51);
  for(const s of sides)m.box(s*.103*w,.385*d,0,.028*w,.071*d,.941*h,honey,.38);
  m.box(0,.409*d,.267*h,.307*w,.173*d,.05*h,honey,.48);
  lens(m,0,0,.942*h,.16*w,.48*d,.058*h,10);
}

function academy(m:LandmarkMesh,museum:boolean){
  const {width:w,depth:d,height:h}=m;
  const wing=museum?stone:ivory,top=museum?.68:.49;
  m.box(0,-.091*d,0,.933*w,.721*d,top*h,wing);
  m.box(0,-.091*d,(top-.03)*h,.97*w,.75*d,.054*h,ceramic);
  for(const s of sides){
    bays(m,wall(s*.4665*w,-.091*d,s,0),d*.68,.1*h,(top-.18)*h,5,museum?1:2);
    bays(m,wall(s*.369*w,.2695*d,0,1),w*.175,.1*h,(top-.18)*h,2,museum?1:2);
  }
  bays(m,wall(0,-.4515*d,0,-1),.861*w,.11*h,(top-.21)*h,10,2);
  // A deep portico with columns, stone steps and a recessed entrance.
  m.box(0,.27*d,0,.49*w,.044*d,top*h,blue,.23);
  for(let i=0;i<3;i++)m.box(0,.346*d,.031*i*h,(.596-.023*i)*w,(.307-.032*i)*d,.031*h,stone);
  const r=Math.min(w*.019,d*.035);
  for(let i=0;i<6;i++){
    const x=(i-2.5)*w*.089;
    m.frustum(x,.409*d,.093*h,r,r,r*.79,r*.79,(top-.093)*h,ivory,0,6);
  }
  m.box(0,.345*d,top*h,.548*w,.202*d,.054*h,ceramic);
  if(museum){
    for(let i=-1;i<=1;i++){
      const x=i*.282*w;
      lens(m,x,-.09*d,.704*h,.151*w,.352*d,(.296-.083*Math.abs(i))*h);
      halo(m,x,-.09*d,.757*h,.168*w,.39*d);
    }
  }else{
    const drum=Math.min(.188*w,.286*d);
    m.frustum(0,-.053*d,.502*h,drum,drum,drum,drum,.202*h,blue,.31,12);
    halo(m,0,-.053*d,.649*h,drum*1.32,drum*1.32);
    lens(m,0,-.053*d,.704*h,drum*1.12,drum*1.12,.296*h);
    vault(m,0,.336*d,.544*h,.555*w,.235*d,.155*h,4);
  }
}

function monument(m:LandmarkMesh){
  const {width:w,depth:d,height:h}=m;
  const r=Math.min(.132*w,.206*d);
  for(let i=0;i<3;i++)m.box(0,0,i*.05*h,(.81-.133*i)*w,(.865-.122*i)*d,.05*h,i===1?ivory:stone);
  m.box(0,0,.15*h,3*r,3*r,.223*h,slate);
  m.box(0,0,.373*h,3.39*r,3.39*r,.042*h,honey,.32);
  for(const s of sides){
    panel(m,wall(0,s*1.5*r,0,s),0,.193*h,1.64*r,.131*h,blue,.21);
    panel(m,wall(s*1.5*r,0,s,0),0,.193*h,1.64*r,.131*h,blue,.21);
    for(const k of sides){
      const a:Vertex=[s*r,k*r,h*.415],b:Vertex=[s*r*.574,k*r*.574,h*.869];
      const c:Vertex=[k*r,-s*r,h*.415],e:Vertex=[k*r*.574,-s*r*.574,h*.869];
      m.quad(a,b,e,c,s===k?ivory:stone);
      m.tri(b,[0,0,h],e,honey,.44);
    }
  }
  halo(m,0,0,.62*h,1.91*r,1.91*r);
  halo(m,0,0,.826*h,1.42*r,1.42*r);
}

function hospital(m:LandmarkMesh){
  const {width:w,depth:d,height:h}=m;
  m.box(0,-.113*d,0,.89*w,.49*d,.851*h,ceramic);
  for(const s of sides){
    bays(m,wall(s*.445*w,-.113*d,s,0),.455*d,.081*h,.74*h,3,4);
    bays(m,wall(s*.282*w,.132*d,0,1),.295*w,.081*h,.74*h,4,4);
  }
  bays(m,wall(0,-.358*d,0,-1),.84*w,.081*h,.74*h,10,4);
  m.box(0,-.113*d,.842*h,.936*w,.556*d,.061*h,stone);
  for(const s of sides)lens(m,s*.29*w,-.113*d,.903*h,.158*w,.251*d,.071*h,10);
  m.box(0,0,0,.241*w,.818*d,.914*h,blue,.22);
  vault(m,0,0,.914*h,.287*w,.887*d,.086*h,3);
  m.box(0,.369*d,.219*h,.383*w,.25*d,.048*h,lagoon,.64);
  // The familiar blue hospital H. No protected emblems or implied helipad.
  const size=Math.min(.181*w,.29*h);
  const front=wall(0,.409*d,0,1);
  for(const s of sides)panel(m,front,s*.285*size,.68*h-.5*size,.213*size,size,ceramic,.88);
  panel(m,front,0,.68*h-.096*size,.36*size,.192*size,ceramic,.88);
}

function station(m:LandmarkMesh){
  const {width:w,depth:d,height:h}=m;
  // Riveted glass train shed. Side pavilions frame the large arched hall.
  const a=-.456*d,b=.332*d;
  for(const side of sides){
    const x=side*.355*w;
    m.box(x,0,0,.247*w,.835*d,.586*h,ivory);
    m.box(x,0,.586*h,.271*w,.894*d,.057*h,slate);
    vault(m,x,0,.643*h,.275*w,.914*d,.121*h,3);
    for(const s of sides)bays(m,wall(x,s*.4175*d,0,s),.225*w,.06*h,.492*h,3,2);
    bays(m,wall(side*.4785*w,0,side,0),d*.784,.06*h,.492*h,6,2);
  }
  m.box(0,(a+b)/2,0,.502*w,b-a,.502*h,blue,.28);
  for(let i=0;i<10;i++){
    const arc=(index:number,y:number,r=1):Vertex=>[
      .251*w*Math.cos(index*Math.PI/10)*r,y,h*(.502+.498*r*Math.sin(index*Math.PI/10))
    ];
    m.quad(arc(i,a,.964),arc(i,b,.964),arc(i+1,b,.964),arc(i+1,a,.964),i%3?glass:patina,.27);
    for(let j=0;j<5;j++){
      const y=a+j*.188*d;
      m.quad(arc(i,y),arc(i,y+.036*d),arc(i+1,y+.036*d),arc(i+1,y),chrome,.62);
    }
    m.tri([0,b,.502*h],arc(i+1,b),arc(i,b),ice,.43);
    m.tri([0,a,.502*h],arc(i,a),arc(i+1,a),glass,.32);
  }
  for(let i=-2;i<=2;i++)m.box(i*.092*w,b,0,.012*w,.037*d,.502*h,ceramic);
  m.box(0,b,.418*h,.536*w,.309*d,.054*h,zinc);
  clock(m,wall(0,b,0,1),.719*h,Math.min(.123*w,.177*h));
}

function worship(m:LandmarkMesh){
  const {width:w,depth:d,height:h}=m;
  m.box(0,0,0,.924*w,.747*d,.62*h,ivory);
  m.box(0,0,.62*h,.965*w,.81*d,.071*h,zinc);
  for(const s of sides){
    for(const i of [-3,-2,-1,0,1,2,3]){
      arch(m,wall(0,s*.3735*d,0,s),i*.116*w,.105*h,.054*w,.436*h,glass,.44);
    }
    bays(m,wall(s*.462*w,0,s,0),.56*d,.17*h,.369*h,4,1);
  }
  m.box(0,.405*d,0,.216*w,.125*d,.375*h,blue);
  m.box(0,.403*d,.375*h,.264*w,.186*d,.055*h,ivory);
  m.frustum(0,0,.691*h,.36*w,.31*d,.282*w,.233*d,.113*h,blue,.42,12);
  halo(m,0,0,.775*h,.423*w,.345*d);
  lens(m,0,0,.804*h,.337*w,.287*d,.196*h,16);
}

function castle(m:LandmarkMesh){
  const {width:w,depth:d,height:h}=m;
  const r=Math.min(.109*w,.151*d);
  m.box(0,0,0,.694*w,.586*d,.401*h,stone);
  m.box(0,-.041*d,.4*h,.376*w,.403*d,.352*h,ivory);
  lens(m,0,-.041*d,.752*h,.221*w,.243*d,.248*h);
  arch(m,wall(0,.293*d,0,1),0,0,.18*w,.335*h,ink,.18);
  for(const s of sides){
    bays(m,wall(0,-.041*d+s*.2015*d,0,s),.315*w,.431*h,.287*h,4,1);
    for(let i=-3;i<=3;i++)m.box(i*w*.072,s*.271*d,.401*h,.045*w,.044*d,.062*h,ivory);
    for(const k of sides){
      const x=s*.357*w,y=k*.306*d;
      m.frustum(x,y,0,r,r,r,r,h*.61,stone,0,8);
      m.frustum(x,y,h*.61,r,r,1.117*r,1.117*r,h*.071,ivory,0,8);
      lens(m,x,y,h*.681,1.19*r,1.19*r,h*.239,8);
      halo(m,x,y,h*.785,1.25*r,1.25*r);
      arch(m,wall(x,y+k*r,0,k),0,h*.39,r*.449,.139*h,blue,.29);
    }
  }
}

function garage(m:LandmarkMesh){
  // The frame's X axis is always longest. Put the single roller door
  // across the short end of a narrow stall and rows along the long side.
  const end=m.width<7.6&&m.depth<4.7&&m.width>m.depth*1.25;
  const w=end?m.depth:m.width,d=end?m.width:m.depth,h=m.height;
  const bays=end?1:Math.max(1,Math.min(16,Math.round(w/3.2)));
  const bay=.95*w/bays;
  const point=(u:number,v:number,z:number):Vertex=>end?[v,-u,z]:[u,v,z];
  m.box(0,0,0,(end?.88:.955)*m.width,(end?.955:.88)*m.depth,.755*h,ceramic);
  m.box(0,0,.755*h,(end?.933:.979)*m.width,(end?.979:.933)*m.depth,.062*h,ice,.87);
  // A low glass shell curves all the way over the continuous light bar.
  // The two chrome strips along the sides follow the same cross-section.
  const profile=[[-.489,.817],[-.437,.92],[-.236,.987],[.153,1],[.38,.965],[.488,.886],[.495,.817]];
  const at=(u:number,i:number)=>point(u*w,profile[i][0]*d,profile[i][1]*h);
  for(let i=0;i<profile.length-1;i++){
    const tint=[blue,glass,patina,glass,blue,ice][i];
    m.quad(at(-.444,i),at(.444,i),at(.444,i+1),at(-.444,i+1),tint,i===5?.88:.26);
    for(const s of sides){
      const a=s<0?-.49:.444,b=s<0?-.444:.49;
      m.quad(at(a,i),at(b,i),at(b,i+1),at(a,i+1),chrome,.28);
      m.tri(point(s*.49*w,0,h*.817),at(s*.49,s<0?i:i+1),at(s*.49,s<0?i+1:i),zinc,.16);
    }
  }
  // High side glazing remains visible when looking along the driveway.
  for(const s of sides){
    const side:Wall=(u,z,offset=0)=>point(s*(.4775+offset)*w,-s*u,z);
    panel(m,side,0,.538*h,.764*d,.147*h,blue,.12,.002);
    panel(m,side,0,.614*h,.717*d,.05*h,patina,.54,.004);
  }
  const front:Wall=(u,z,offset=0)=>point(u,(.44+offset)*d,z);
  for(let i=0;i<bays;i++){
    const x=(i-(bays-1)/2)*bay;
    panel(m,front,x,0,bay*.907,h*.724,ink,0,.005);
    // Individual sections leave dark channels between the slats.
    for(let j=0;j<4;j++)panel(m,front,x,(.027+j*.126)*h,.824*bay,.11*h,j%2?blue:slate,.08,.011);
    panel(m,front,x,.553*h,.824*bay,.121*h,patina,.56,.011);
    panel(m,front,x,.151*h,.212*bay,.037*h,chrome,.27,.016);
    panel(m,front,x,.676*h,.823*bay,.022*h,ice,.92,.013);
  }
}

export function civicModel(kind:string,m:LandmarkMesh){
  switch(kind){
    case 'church':case 'chapel':return church(m,kind==='chapel');
    case 'townhall':return townHall(m);
    case 'school':return school(m);
    case 'museum':case 'university':return academy(m,kind==='museum');
    case 'monument':return monument(m);
    case 'hospital':return hospital(m);
    case 'station':return station(m);
    case 'worship':return worship(m);
    case 'castle':return castle(m);
    case 'garage':return garage(m);
  }
}
