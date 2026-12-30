import type {LandmarkMesh,Vertex} from './mapLandmarkMesh.ts';

const white=0xf5ffff,chrome=0xc6e8f3,ice=0x70edff,glass=0x12609a,ink=0x07345f,lime=0xd5ff48;
const seats=[0x006cc4,0x14bded,0x16478a,0x3771d5,0x189ac5,0x55dee5,0x2d4d9d];
const mix=(a:Vertex,b:Vertex,t:number,lift=0):Vertex=>[
  a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t+lift,
];

// Coordinates in plan are fractions of the two half-extents. The markings
// and their clearances from the turf stay in metres even on a wide stadium.
export function sportsModel(kind:string,m:LandmarkMesh){
  const w=m.width/2,d=m.depth/2,h=kind==='stadium'?.72*m.height:m.height;
  const p=(x:number,y:number,z:number):Vertex=>[x*w,y*d,z];
  const panel=(x:number,y:number,z:number,sx:number,sy:number,color:number,glow=0)=>{
    const a=sx/2,b=sy/2;
    m.quad(p(x-a,y-b,z),p(x+a,y-b,z),p(x+a,y+b,z),p(x-a,y+b,z),color,glow);
  };
  const box=(x:number,y:number,z:number,sx:number,sy:number,height:number,color:number,glow=0)=>
    m.box(x*w,y*d,z,sx*w,sy*d,height,color,glow);

  if(kind==='pool'){
    box(0,0,0,1.98,1.98,h*.17,chrome);
    panel(0,0,h*.22,1.84,1.8,0x0981c9,.2);
    for(let i=0;i<8;i++){
      const y=(i-3.5)*.212;
      panel(0,y,h*.27,1.8,.207,i%2?0x22dafa:0x32edf2,.28);
      panel(0,y,h*.34,1.52,.024,ink);
      for(const side of [-1,1]){
        panel(.76*side,y,h*.34,.02,.1,ink);
        box(.942*side,y,h*.17,.064,.109,h*.41,white,.16);
        panel(.942*side,y,h*.63,.058,.103,glass);
      }
    }
    for(let i=-4;i<=4;i++){
      const y=i*.212;
      panel(0,y,h*.4,1.4,.03,Math.abs(i)<=1?0xffef4c:white,.45);
      for(const side of [-1,1])panel(.8*side,y,h*.4,.2,.03,0xff5338,.25);
    }
    return;
  }

  if(kind==='sports_hall'){
    // Two swept wings frame a blue glass spine. The high tips sit at
    // opposite ends of the building so its outline changes on rotation.
    for(const side of [-1,1]){
      const shell=Array.from({length:17},(_,j)=>{
        const t=(j-8)/8,x=.968*t,rise=1-t*t;
        const span=.55+.31*rise,crest=.57+.38*rise;
        const wing=.35+.64*(1-((t-.36*side)/1.4)**2);
        const at=(y:number,z:number)=>p(x,side*y,z*h);
        return [at(span*.89,0),at(span,.32),at(span,.39),
          at(span+.132,wing-.057),at(span+.125,wing),at(span*.86,wing-.01),
          at(span*.77,wing-.058),at(span*.59,crest*.72),at(span*.35,crest*.92),
          at(span*.28,crest*.94),at(0,crest)];
      });
      for(let i=0;i<16;i++){
        const a=shell[i],b=shell[i+1];
        const strip=(j:number,color:number,glow:number)=>m.quad(a[j],b[j],b[j+1],a[j+1],color,glow);
        strip(0,i%3?ink:glass,.23);
        strip(1,ice,.89);
        strip(2,i%3?0x0885c6:0x05619d,.29);
        strip(3,lime,.95);
        strip(4,white,.38);
        strip(5,0x24f6e1,.76);
        strip(6,0x0565a3,.25);
        strip(7,white,.34);
        strip(8,ice,.83);
        strip(9,i%2?0x00becb:0x008cc4,.4);
        if(i%2===1){
          const rib=(j:number,t:number)=>mix(a[j],b[j],t,.017*h);
          for(const j of [7,8,9])m.quad(rib(j,0),rib(j,.093),rib(j+1,.093),rib(j+1,0),chrome,.72);
        }
        m.quad(a[1],mix(a[1],b[1],.13),mix(a[3],b[3],.66),mix(a[3],b[3],.55),white,.42);
      }
      for(const end of [0,16]){
        const edge=shell[end],foot=p(edge[0][0]/w,0,0);
        for(let i=0;i<edge.length-1;i++)m.tri(foot,edge[i],edge[i+1],i%2?glass:0x039ebc,.31);
      }
      box(0,side*.823,0,.51,.1,.26*h,glass,.34);
      box(0,side*.898,.26*h,.63,.2,.06*h,white,.48);
      box(0,side*.978,.21*h,.6,.04,.05*h,ice,.93);
    }
    return;
  }

  const field=(a:number,b:number)=>{
    const tennis=kind==='tennis';
    if(tennis)panel(0,0,.24,a*2,b*2,0x088bce,.18);
    else for(let i=0;i<10;i++)panel((i-4.5)*a/5,0,.24,a/5,2*b,i%2?0x0ccd72:0x2ceb79,.23);
    // White lines stay round and have the same weight on both axes.
    const stroke=Math.min(a*w,b*d)*.025,xs=stroke/w,ys=stroke/d;
    const line=(x:number,y:number,sx:number,sy:number)=>panel(x,y,.37,sx,sy,white,.68);
    for(const side of [-1,1]){
      line(0,side*b,2*a+xs,ys);
      line(side*a,0,xs,2*b);
    }
    // Unknown sport: just show the grass and boundary. Only add the
    // discipline-specific lines and equipment on a confirmed court.
    if(kind==='pitch')return;
    if(tennis){
      for(const side of [-1,1]){
        line(0,side*b*.75,2*a,ys);
        line(side*a*.54,0,xs,b*1.5);
        box(0,side*b*1.05,.37,xs*2,ys*2,h-.37,ink);
      }
      line(0,0,a*1.08,ys);
      box(0,0,.37,xs,2.1*b,h*.58,ink);
      box(0,0,.37+h*.58,xs*1.6,b*2.1,.09,white,.6);
      return;
    }
    line(0,0,xs,b*2);
    for(const side of [-1,1]){
      for(const [length,span] of [[.286,.56],[.103,.255]]){
        line(side*a*(1-length),0,xs,span*2*b);
        for(const y of [-span,span])line(side*a*(1-length/2),y*b,length*a,ys);
      }
      const goal=Math.min(h,2.4);
      for(const y of [-.135,.135])box(side*a,b*y,.37,xs,ys,goal*.89-.37,white,.55);
      box(side*a,0,goal*.89,xs,b*.27,goal*.11,white,.55);
    }
    const circle=(i:number,r:number):Vertex=>[Math.cos(i*Math.PI/10)*r,Math.sin(i*Math.PI/10)*r,.37];
    const r=Math.min(a*w,b*d)*.274;
    for(let i=0;i<20;i++)m.quad(circle(i,r),circle(i,r+stroke),circle(i+1,r+stroke),circle(i+1,r),white,.68);
  };
  if(kind==='pitch'||kind==='soccer'||kind==='tennis'){
    box(0,0,0,1.98,1.98,.12,kind==='tennis'?0x0ba886:0x078655,.13);
    if(kind==='tennis')field(.724,.705);
    else field(.89,.872);
    return;
  }

  const stadium=kind==='stadium';
  if(!stadium && kind!=='track')return;
  // Two true straights joined by semicircular turns. Every lane, seat
  // tier and roof segment shares the tangent points of the same sweep.
  const bends=12,straights=stadium?6:1,half=bends+straights,count=half*2;
  const path=Array.from({length:count},(_,i)=>{
    const j=i%half,side=i<half?1:-1;
    const t=Math.PI*(j/bends-.5);
    const x=j<=bends?.36:.36*(1-2*(j-bends)/straights);
    const c=j<=bends?Math.cos(t):0,s=j<=bends?Math.sin(t):1;
    return (r:number,z:number)=>p(side*(x+.64*c*r),side*s*r,z);
  });
  const inside=stadium?.512:.696,outside=stadium?.68:.952,lanes=stadium?4:6;
  const lane=(outside-inside)/lanes;
  const sails=stadium?path.map(point=>{
    const [x,y]=point(1,0);
    const curl=(.5+.5*Math.sin(Math.PI*x/w*Math.sign(y)))**2;
    const peak=(.62+.29*curl+.08*Math.abs(y/d))*h;
    return [point(.695,peak-.046*h),point(.695,peak),point(.748,peak+.036*h),
      point(.865,peak+.06*h),point(.90,peak+.065*h),point(.999,peak-.074*h)];
  }):[];
  if(!stadium){
    // Mown stripes reach right up to the curved inner kerb. A mapped
    // athletics track by itself says nothing about a football pitch.
    const grass=(i:number)=>i%2?0x3cd878:0x4fe475;
    for(let j=0;j<6;j++)panel((j-2.5)*.12,0,.12,.12,2*inside,grass(j),.25);
    for(const end of [0,half]){
      for(let j=0;j<bends/2;j++){
        const a=path[end+j](inside,.12),b=path[end+bends-j](inside,.12);
        const c=path[end+j+1](inside,.12);
        if(j+1===bends/2)m.tri(a,b,c,grass(j),.25);
        else m.quad(a,b,path[end+bends-j-1](inside,.12),c,grass(j),.25);
      }
    }
  }
  for(let i=0;i<count;i++){
    const a=path[i],b=path[(i+1)%count];
    const band=(r:number,z:number,r2:number,z2:number,color:number,glow=0)=>
      m.quad(a(r,z),a(r2,z2),b(r2,z2),b(r,z),color,glow);
    if(stadium)m.tri([0,0,.12],a(inside,.12),b(inside,.12),0x08a95e,.2);
    for(let j=0;j<=lanes;j++){
      const start=inside+j*lane;
      band(start,.12,start+.008,.12,white,.54);
      if(j<lanes)band(start+.008,.12,start+lane,.12,j%2?0xf7684b:0xec4e38,.23);
    }
    if(!stadium){
      band(outside+.008,.12,outside+.02,0,0xb4e3ec,.12);
      continue;
    }

    // Two banks of seats, interrupted by access stairs and individual
    // aisle lights. All variations are stable as the camera moves.
    const bank=(r:number,z:number,r2:number,z2:number,level:number)=>{
      const step=(r2-r)/4,rise=(z2-z)/4;
      const sector=(i*17+level*5+(m.seed>>>0))%53;
      for(let row=0;row<4;row++){
        const k=r+row*step,t=z+row*rise;
        const color=seats[(sector+row*3)%seats.length];
        band(k,t,k+step,t+rise,color,row%2?.29:.13);
        if(row%2!==level)continue;
        const f=.15+((sector*7+row*19)%60)/100;
        const at=(u:number,v:number)=>mix(a(k+step*v,t+rise*v),b(k+step*v,t+rise*v),u,.009*h);
        m.quad(at(f,.1),at(f,.85),at(f+.137,.85),at(f+.137,.1),sector%3?white:0xffe98a,.92);
      }
      if(i%3===0){
        const landing=(t:number,u:number)=>mix(a(r+t*(r2-r),z+t*(z2-z)),b(r+t*(r2-r),z+t*(z2-z)),u,.012*h);
        m.quad(landing(0,0),landing(1,0),landing(1,.125),landing(0,.125),chrome,.39);
      }
    };
    band(.688,.12,.7,h*.105,ink,.12);
    bank(.7,h*.105,.78,h*.282,0);
    band(.78,h*.282,.794,h*.282,white,.61);
    band(.794,h*.282,.794,h*.34,lime,.82);
    bank(.794,h*.34,.9,h*.53,1);
    band(.9,h*.53,.948,h*.53,white,.18);
    band(.948,h*.53,.948,h*.465,ice,.9);
    // Glazed lobby and illuminated canopies project over the steps.
    band(.948,h*.465,.925,h*.23,i%2?glass:0x138ec8,.17);
    band(.925,h*.23,.893,.04*h,ink,.1);
    band(.893,.04*h,.959,.04*h,chrome,.08);
    band(.959,.04*h,.992,0,0x7ba9bb);
    if(i%3===1){
      band(.918,h*.237,.999,h*.206,white,.47);
      band(.999,h*.206,.999,h*.17,ice,.88);
      for(const start of [.12,.53]){
        const door=(f:number,r:number,z:number)=>mix(a(r,z*h),b(r,z*h),f);
        m.quad(door(start,.9,.04),door(start,.928,.19),door(start+.35,.928,.19),
          door(start+.35,.9,.04),0x6ae2fc,.51);
      }
    }
    const brace=(u:number,r:number,z:number)=>mix(a(r,z*h),b(r,z*h),u);
    const offset=i%2?.68:.19;
    m.quad(brace(offset,.92,.043),brace(.42,.965,.53),brace(.55,.965,.53),brace(offset+.13,.92,.043),white,.27);

    // The two roof wings sweep upwards towards opposite corners.
    const l=sails[i],r=sails[(i+1)%count];
    const shell=(j:number,color:number,glow:number)=>m.quad(l[j],l[j+1],r[j+1],r[j],color,glow);
    shell(0,ice,.95);
    shell(1,white,.34);
    shell(2,i%3?0x00a9ce:0x026eb5,.48);
    shell(3,0x23ffe6,.94);
    shell(4,white,.29);
    m.quad(l[5],a(.948,h*.53),b(.948,h*.53),r[5],i%3?glass:ice,i%3?.17:.78);
    const rib=(j:number,u:number)=>mix(l[j],r[j],u,.023*h);
    if(i%3===0)for(const [from,to] of [[1,4],[4,5]]){
      m.quad(rib(from,0),rib(to,0),rib(to,.104),rib(from,.104),white,.42);
    }
  }
  panel(.29,(inside+outside)/2,.26,.016,outside-inside,white,.7);
  for(let i=0;i<lanes;i++)panel(-.25+i*.06,inside+(i+.5)*lane,.26,.012,lane,white,.62);
  if(!stadium)return;
  field(.532,.41);

  // Twin elliptical bows rise free of the roof. Their swept glass faces
  // narrow at the feet; radial stays suspend the canopy over the stands.
  for(const side of [-1,1]){
    const arch=Array.from({length:17},(_,i)=>{
      const theta=(i-8)*Math.PI/16,u=Math.cos(theta),x=.93*Math.sin(theta);
      const y=.212+.688*u,z=.16+.84*u**1.5;
      const at=(offset:number,dip:number)=>p(x,side*(y+offset*u),m.height*(z-dip));
      return [at(-.048,.09),at(-.044,.027),at(.029,0),at(.062,.04),at(.011,.147)];
    });
    for(let i=0;i<16;i++){
      const a=arch[i],b=arch[i+1];
      const band=(j:number,color:number,glow:number)=>m.quad(a[j],b[j],b[j+1],a[j+1],color,glow);
      band(0,ice,.91);
      band(1,white,.46);
      band(2,lime,.93);
      band(3,i%2?0x048dc6:0x16d4db,.54);
      if(i>=5 && i<=11 && i%2===1){
        const [x,y]=a[0];
        const foot:Vertex=[x*.83,y*.925,h*.59];
        m.quad(foot,[foot[0]+w*.013,foot[1],foot[2]],mix(a[0],b[0],.065),a[0],white,.67);
      }
    }
  }

  for(const x of [-.758,.758])for(const y of [-.645,.645]){
    const mast=m.height*.95;
    box(x,y,.46*h,.024,.033,.892*mast-.46*h,chrome,.27);
    box(x,y,.874*mast,.174,.034,.12*mast,ink);
    panel(x,y,mast,.164,.03,ice,.84);
    for(const side of [-1,1])for(let i=-1;i<=1;i++){
      const a=x+.052*i,b=y+side*.019;
      m.quad(p(a-.022,b,.892*mast),p(a+.022,b,.892*mast),p(a+.022,b,.983*mast),p(a-.022,b,.983*mast),white,1);
    }
  }
}
