import type {LandmarkFrame} from './mapLandmarkMesh.ts';

// Names are shared by the wall shader, the skyline tests and the roof builder.
// Height is a multiplier on the local parcel scale. Deck is the fraction
// consumed by the base, reserving part of the same height cap for the crown.
export const buildings=[
  ['SAIL',1.8,1],
  ['BIOSPHERE',.92,.38],
  ['TERRACES',.88,1],
  ['OBSERVATORY',1.7,.26],
  ['MARINA',.64,.72],
  ['TWIN',2.1,.29],
  ['ATRIUM',.74,.47],
  ['GARDEN',.71,.65],
  ['ARCADE',1.24,.39],
  ['CRYSTAL',1.42,1],
  ['LAGOON',.55,1],
  ['ORBIT',1.38,.36],
] as const;
export const buildingIndex=(design:number)=>Math.min(buildings.length-1,Math.floor(design*buildings.length));
export const architectureGLSL=buildings.map(([name],i)=>'const int '+name+'='+i+';').join('\n')+
  '\nint building(float sampleId){return min('+ (buildings.length-1)+',int(sampleId*'+buildings.length+'.));}\n';

type Point=readonly [number,number];
export type Parcel={seed:number;centre:Point;design:number;height:number;convex:boolean;rings:Point[][];
  residence?:1|2|3;
  district?:'harbour'|'garden'|'centre'};

// A decoration must stay on the actual parcel. A polygon with a courtyard
// may have its centroid in the void. Use an inscribed circle of one of
// the roof triangles in that case. No feature bridges two buildings.
export function roofSeat(lot:Parcel,coords:number[],indices:number[]){
  const [x,y]=lot.centre;
  if(lot.convex){
    const ring=lot.rings[0];
    let radius=Infinity;
    for(let i=0;i<ring.length;i++){
      const [a,b]=ring[i], [c,d]=ring[(i+1)%ring.length];
      const length=Math.hypot(c-a,d-b);
      if(length)radius=Math.min(radius,Math.abs((x-a)*(d-b)-(y-b)*(c-a))/length);
    }
    return {x,y,radius};
  }
  let best={x,y,radius:0};
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*2,b=indices[i+1]*2,c=indices[i+2]*2;
    const ax=coords[a],ay=coords[a+1],bx=coords[b],by=coords[b+1],cx=coords[c],cy=coords[c+1];
    const u=Math.hypot(bx-cx,by-cy),v=Math.hypot(cx-ax,cy-ay),w=Math.hypot(ax-bx,ay-by);
    const sum=u+v+w;
    const radius=Math.abs((bx-ax)*(cy-ay)-(cx-ax)*(by-ay))/sum;
    if(radius>best.radius)best={x:(ax*u+bx*v+cx*w)/sum,y:(ay*u+by*v+cy*w)/sum,radius};
  }
  return best;
}

const shapes=['orb','column','halo','arch','fin','spire'] as const;
const finishes=['ice','chrome','cobalt','leaf','pearl','violet','gold','aqua'] as const;
type Shape=typeof shapes[number];
type Finish=typeof finishes[number];
export const roofGLSL=[shapes,finishes].flatMap(items=>items.map((name,i)=>
  'const int '+name.toUpperCase()+'='+i+';')).join('\n');

// Scatter regularly spaced parcels across the design space. This is a
// coordinate seed only: camera, zoom, local time and account are not inputs.
export function mixParcel(n:number){
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}

export function massing(seed:number,design:number){
  const level=mixParcel(seed^0x69be4);
  const relief=mixParcel(seed^0x5aae2);
  const finish=mixParcel(seed^0xb2b31);
  const [kind,,top]=buildings[buildingIndex(design)];
  // The roof is lower on a site with a tall superstructure. Vertical
  // proportions are independent of plan form, glass and seam placement.
  const deck=top===1 ? 1:Math.max(.18,Math.min(.88,top+((level>>>24)/255-.42)*.42));
  const size=((relief>>>24)/255)*.45+.53;
  // All four numbers fit exactly into a GPU float attribute. They drive
  // plan and setback, cladding, roof subdivision and colour respectively.
  const traits=[level&0x7fffff,finish&0xffff,relief&0x7fff,(finish>>>16)/65536];
  return {kind,deck,traits,size};
}
export type Massing=ReturnType<typeof massing>;

// Low, deep roofs have room for a connected architectural composition.
// The frame is fully inscribed, even on L-shaped and courtyard sites.
// Dimensions below are fractions of its half-axes. The same 20-float
// instances, terrain datum and runner height limit apply to every piece.
export function buildGallery(lot:Parcel,f:LandmarkFrame,out:number[],plan:Massing){
  if(f.width<13 || f.depth<3.6)return false;
  const style=(lot.seed>>>0)%5;
  const {size,traits}=plan;
  const deck=plan.deck=.43+.11*size+.026*(style%3);
  traits[2]|=(style+1)<<15;
  const c=Math.cos(f.angle),s=Math.sin(f.angle);
  const w=f.width*.488,d=f.depth*.483;
  const mirror=lot.seed&8?-1:1;
  const part=(shape:Shape,finish:Finish,u:number,v:number,rx:number,ry:number,
    bottom:number,top:number,bow=0,cross=false)=>{
    const x=u*w*mirror,y=v*d;
    const a=rx*w,b=ry*d;
    out.push(...lot.centre,lot.height,lot.design,f.x+c*x-s*y,f.y+s*x+c*y,
      shapes.indexOf(shape),finishes.indexOf(finish),cross?b:a,cross?a:b,
      deck+(1-deck)*bottom,deck+(1-deck)*top,
      cross?-s:c,cross?c:s,0,bow*mirror,...traits);
  };
  const glass=traits[3]>.56?'aqua':'cobalt';
  if(style===0){
    // Cascading conservatory. Receding levels expose planted terraces.
    part('column',glass,0,0,.98,.98,-.08,.29);
    part('column','pearl',0,0,.99,.99,.26,.34);
    part('column','leaf',0,0,.92,.89,.33,.365);
    const step=.25+.096*size;
    part('column','ice',-step,0,.54,.73,.35,.66);
    part('column','pearl',-step,0,.59,.79,.63,.74);
    part('orb',glass,-step-.1,0,.40,.66,.56,1);
    part('orb','aqua',.53,0,.21,.56,.27,.68);
    part('arch','gold',.53,0,.031,.69,.15,.75,0,true);
  }else if(style===1){
    // Three folded sails. Offset crests leave light slots between shells.
    for(let i=0;i<3;i++){
      const u=(i-1)*.565,peak=1-i*(.13+.09*size);
      part('fin',i===1?'aqua':glass,u,0,.365,.83,-.06,peak*.88,.86);
      part('fin','pearl',u,0,.394,.91,-.085,peak,.86);
    }
  }else if(style===2){
    // A winter garden under transverse pearl arches.
    part('fin','pearl',0,0,.99,.97,-.04,.17);
    part('orb',glass,-.04,0,.948,.86,-.57,.96);
    const count=f.width>33?5:3;
    for(let i=0;i<count;i++){
      const u=(2*i/(count-1)-1)*.79;
      const radius=Math.sqrt(1-u*u);
      part('arch',i===0?'chrome':'pearl',u,0,.027,.93*radius,-.63,.18+.82*radius,0,true);
    }
  }else if(style===3){
    // Staggered twin blades sharing one planted podium.
    part('fin','pearl',0,0,.99,.98,-.05,.085);
    part('fin','leaf',0,0,.94,.89,.075,.105);
    part('fin',glass,-.17,-.43,.81,.38,.08,1,.84);
    part('fin','ice',.22,.42,.76,.37,.08,.75,-.93);
    part('fin','pearl',-.17,-.75,.81,.074,.08,1,.84);
    part('fin','pearl',.22,.75,.76,.079,.08,.75,-.93);
    part('arch','pearl',.06,0,.047,.98,.05,.97,0,true);
  }else{
    // An offset circular pavilion meets a long swept canopy.
    part('fin',glass,.13,0,.85,.82,-.09,.61,.8);
    part('column','aqua',-.59,0,.355,.94,-.04,.73);
    part('halo','pearl',-.59,0,.40,.998,.65,.82);
    part('orb','ice',-.59,0,.334,.80,.52,1);
    part('spire','chrome',.78,0,.11,.26,-.04,.81);
  }
  return true;
}

// One instanced draw for all skyline details. The packed layout matches
// site, extent, edge, extra and traits in the vertex shader.
export function buildCrown(lot:Parcel,coords:number[],indices:number[],output:number[],plan:Massing){
  const {centre,design,height}=lot;
  const {kind,deck,traits,size}=plan;
  if(deck===1)return;
  const {x,y,radius}=roofSeat(lot,coords,indices);
  if(!Number.isFinite(radius)||radius<1.6)return;
  let state=lot.seed;
  const random=()=>{state=(state+0x9e3779b9)>>>0;return mixParcel(state)/4294967296;};
  const pick=<T>(a:readonly T[])=>a[Math.floor(random()*a.length)];
  const radiusM=Math.min(22,radius*.96);
  const angle=(random()-.5)*Math.PI;
  const c=Math.cos(angle),s=Math.sin(angle);
  const glass=()=>pick<Finish>(['ice','aqua','cobalt','ice','aqua','violet']);
  const metal=()=>pick<Finish>(['pearl','chrome','pearl','gold']);
  // All pieces of an assembly share the same foundation height. Clip their
  // bounding discs before rotation, including the corners of rectangular fins.
  const part=(shape:Shape,finish:Finish,u:number,v:number,rx:number,ry:number,low:number,high:number,
    twist=0,detail=0)=>{
    const box=shape==='fin'?Math.hypot(rx,ry):Math.max(rx,ry);
    const fit=Math.min(1,(1-Math.hypot(u,v))/box);
    const z=(v:number)=>deck+(1-deck)*v;
    output.push(...centre,height,design,x+radiusM*(c*u-s*v),y+radiusM*(s*u+c*v),
      shapes.indexOf(shape),finishes.indexOf(finish),rx*radiusM*fit,ry*radiusM*fit,z(low),z(high),
      Math.cos(angle+twist),Math.sin(angle+twist),detail,0,...traits);
  };
  const n=2+Math.floor(random()*3);
  const width=.5+random()*.46;
  const offset=random()*.46-.23;
  const detail=random();
  // Atrium villas with a panoramic winter garden, and terraced blocks
  // with floating balconies. Other homes retain the existing sky gardens,
  // twisted glass fins and glazed roof galleries of this district.
  if(lot.residence && (lot.seed&3)===0){
    const material=glass();
    const count=lot.residence===2?3:2;
    for(let i=0;i<count;i++){
      const start=i*.66/count,end=(i+1)*.66/count;
      const radius=.91-.13*i, x=offset*i*.52;
      part('column',material,x,0,radius*.92,radius*.82,start-.06,end);
      part('halo','pearl',x,0,radius,radius*.93,end-.11,end+.036);
      part('halo','leaf',x,0,radius*.98,radius*.88,end-.054,end+.011);
    }
    part('orb','ice',0,0,.57,.53,.55,1);
    part('arch','chrome',0,0,.63,.04,.5,1,.4);
    return;
  }
  // Local landmarks fit inside the same inscribed disc and height budget.
  // Cylindrical glass tanks share a porcelain stem and two polished rims.
  if(lot.district==='harbour' && kind==='OBSERVATORY'){
    const r=.68+.24*size,neck=.36+.14*detail;
    part('column','pearl',0,0,.24,.24,-.08,neck+.1);
    part('orb','aqua',0,0,r,r,neck-.16,neck+.28);
    part('column',width>.7?'ice':'aqua',0,0,r,r,neck,.88);
    part('halo','chrome',0,0,r+.04,r+.04,neck,neck+.08);
    part('orb','ice',0,0,r,r,.78,1);
    part('halo','pearl',0,0,r+.045,r+.045,.83,.92);
    return;
  }
  if(lot.district==='garden' && kind==='BIOSPHERE'){
    const r=.81+.16*width;
    part('orb',detail<.48?'aqua':'ice',0,0,r,r,-.22,.98);
    part('halo','pearl',0,0,r,r,.01,.14);
    for(let i=0;i<n;i++)part('arch','chrome',0,0,r+.02,.046,-.24,1,Math.PI*i/n);
    return;
  }
  if(lot.district==='centre' && kind==='TWIN'){
    for(const dir of [-1,1]){
      const top=dir<0?.64+.25*detail:1;
      part('fin','pearl',dir*.34,0,.30,width*.58,-.06,top,0,.15);
      part('fin','ice',dir*.31,0,.24,width*.67,-.05,top*.985,0,.15);
    }
    part('fin','chrome',0,0,.54,.11,.35,.42);
    return;
  }
  // Compose a second, independent skyline over any occupied deck. A spine
  // carries twisting terraces, or a fan of blades grows from the deck.
  // Their bearings, spacing and materials are local to the parcel so a
  // re-query from the other end of the street produces the same building.
  const composition=mixParcel(lot.seed^0x6ba72);
  if((composition&1)===1){
    const stepped=(composition&2)===2;
    const sweep=(.85+random()*1.76)*(offset<0?-1:1);
    const cladding=glass(),trim=metal();
    const taper=random()*.5;
    const count=n+Number(stepped);
    const peak=1+Math.floor(random()*(count-1));
    if(stepped)part(pick(['fin','column'] as const),cladding,0,0,.15+.30*size,.33*width,-.08,.96);
    for(let i=0;i<count;i++){
      const t=i/(count-1);
      const theta=sweep*(t-.5);
      const turn=theta+offset;
      const distance=stepped?.12:.37+.19*width;
      const x=distance*Math.sin(theta);
      const y=distance*(Math.cos(theta)-(stepped?0:.84));
      const length=(1.-t*taper)*size;
      const high=stepped?.34+.66*t:1.-.7*Math.abs(i-peak)/(count-1);
      const low=stepped?high-.21-detail*.13:-.09;
      const material=i===peak?trim:cladding;
      part('fin',material,x,y,stepped?length:(.20+.26*width)/count,stepped?.43*width:length*.62,
        low,high,turn,stepped?.04:.17+.53*random());
    }
    if(!stepped && detail<.55)part('arch',trim,0,0,.94,.085,-.12,.91,sweep*.15);
    if(stepped && detail>.58)part('orb',detail>.8?'leaf':trim,0,0,.32,.20,.89,1,.5*sweep+offset);
    return;
  }
  switch(kind){
    case 'BIOSPHERE':{
      const cover=glass();
      part('orb',cover,0,0,size,width,-.22,1);
      if(detail<.33)part('halo',metal(),0,0,size+.05,width+.05,.05,.22);
      else if(detail<.7)part('arch',metal(),0,0,.98,.08,-.11,1);
      break;
    }
    case 'OBSERVATORY':{
      const pole=width*.38;
      part(pick(['column','spire'] as const),metal(),0,0,pole,pole,-.05,.86);
      const head=pick(['orb','column'] as const);
      part(head,glass(),0,0,size*.84,size*.84,.44,.83);
      if(detail<.62)part('halo',metal(),0,0,size,size,.49,.59);
      part(pick(['orb','spire'] as const),metal(),0,0,.13,.13,.78,1);
      break;
    }
    case 'MARINA':
    case 'ATRIUM':{
      const bays=kind==='MARINA'?1:n;
      const material=glass();
      for(let i=0;i<bays;i++){
        const v=(2*i-bays+1)*.84/bays;
        part('orb',material,offset,v,size,.85/bays*width,-.27,i===0?1:.6+.4*random());
      }
      break;
    }
    case 'TWIN':{
      const count=detail<.48?2:3;
      for(let i=0;i<count;i++){
        const u=(i-(count-1)*.5)*1.44/count;
        part('fin',glass(),u,offset*(i%2?1:-1),(.48+.19*random())/count,width*.55,
          -.08,i===0?1:.45+.5*random(),i%2?Math.PI:0,.08+.42*random());
      }
      if(detail>.24)part('fin',metal(),0,0,.51,.155,.31,.40);
      break;
    }
    case 'GARDEN':
      for(let i=0;i<n;i++){
        const a=i*2*Math.PI/n;
        const r=.29+.21*random();
        part('orb','leaf',Math.cos(a)*.47,Math.sin(a)*.47,r,r,-.18,.44+.56*random());
      }
      if(detail>.6)part('spire','chrome',0,0,.15,.15,0,1);
      break;
    case 'ARCADE':{
      const frames=detail<.46?1:2;
      for(let i=0;i<frames;i++)part('arch',metal(),0,frames===1?0:i?.22:-.22,.93,.125,-.16,i?.71:1);
      if(detail>.25)part('orb',glass(),0,0,size*.41,width*.41,-.14,.26+.29*random());
      break;
    }
    case 'ORBIT':{
      const core=glass();
      part('column',core,0,0,width*.43,width*.43,-.06,.87);
      const tiers=detail<.62?2:3;
      for(let i=0;i<tiers;i++){
        const r=.53+.39*random();
        const z=.11+.78*i/tiers;
        part(i%2===0?'halo':'column',i?metal():glass(),0,0,r,r,z,z+.43/tiers);
      }
      part(pick(['orb','spire'] as const),metal(),0,0,.23,.23,.78,1);
      break;
    }
  }
}
