import {legacyPortrait} from './legacyPortrait.ts';
import { choices, hasVisor, type Look } from '../settings';
import { fitBody } from './fitBody.ts';

// Centimetres, Y up, Z forward. A cross section is height, width-radius,
// depth-radius, centre X, centre Z. Panels can be asymmetric on both axes.
type Ring = [number,number,number,number?,number?];
type Point = [number,number,number];
type Surface = (angle:number,v:number) => Point;
type Shape = (p:Point,angle:number,v:number) => Point;
const {sin,cos,PI,abs,pow} = Math;
const tau=2*PI;
export const stride=12;
const ink='#070f22', rubber='#101730', ice='#e6f4ff', silver='#94a8c7';
const face=1, chest=2, sleeve=3, trouser=4, visor=5, metallic=6, fibre=7, dermis=8, ground=9, footwear=10, crop=11;
const white='#ffffff';

// Give the front 135° three quarters of the head tile. The remaining
// circumference wraps continuously to the seam behind the ears.
function portraitU(u:number){
  const offset=u-.5, distance=abs(offset);
  return .5+Math.sign(offset)*(distance<=.1875?2*distance:.375+(distance-.1875)*.4);
}

// Keep the original proportions and UV coordinates, but round the
// transitions where straight bands would catch the key light. Interpolate
// the width, depth and offset independently. At extrema use a flat tangent
// so the resulting surface cannot overshoot the temple or chin.
const skull:Ring[]=[[179,.1,.1,0,-1],[178,4.7,5.3,0,-1],[175,7.4,8.3,0,-1],[171,8.7,9.7,0,-.8],
    [168,8.85,9.95,0,-.8],[166,8.72,9.9,0,-.85],[164,8.8,9.8,0,-.8],
    [162.5,8.44,9.52,0,-.5],[161,8.05,9.44,0,-.36],[159.4,7.53,8.52,0,.46],
    [158.3,7.08,7.98,0,.9],[157.1,6.42,7.16,0,1.69],[156.2,5.69,5.97,0,2.89],
    [155.48,4.64,4.75,0,3.86],[154.91,3.32,3.14,0,4.65],[154.52,.045,.03,0,5.22]];
function headSection(height:number):Ring {
  let i=1;
  while(i<skull.length-1 && skull[i][0]>height)i++;
  const span=skull[i-1][0]-skull[i][0], t=(skull[i-1][0]-height)/span;
  function radius(k:1|2|4) {
    const value=(j:number)=>skull[j][k]??0;
    const slope=(j:number)=>(value(j+1)-value(j))/(skull[j][0]-skull[j+1][0]);
    const tangent=(j:number)=>{
      if(!j)return slope(0);
      if(j===skull.length-1)return slope(j-1);
      const a=slope(j-1),b=slope(j);
      return a*b<=0?0:2*a*b/(a+b);
    };
    return value(i-1)+(value(i)-value(i-1))*t*t*(3-2*t)+
      span*t*(1-t)*((1-t)*tangent(i-1)-t*tangent(i));
  }
  return [height,radius(1),radius(2),0,radius(4)];
}
// Resample once, shared by live looks, portraits and catalogue renders.
const headSteps=72;
const headRings=Array.from({length:headSteps+1},(_,i)=>
  headSection(skull[0][0]+(skull[skull.length-1][0]-skull[0][0])*i/headSteps));

function pattern(rows:Ring[], transform?:Shape):Surface{
  const start=rows[0][0], end=rows[rows.length-1][0];
  return (angle,v) => {
    const y=start+(end-start)*v;
    let i=rows===headRings ? Math.max(1,Math.ceil(v*headSteps)) : 1;
    while(rows[i][0]>y && i<rows.length-1) i++;
    const [y0,w0,d0,x0=0,z0=0]=rows[i-1], [y1,w1,d1,x1=0,z1=0]=rows[i];
    const f=(y-y0)/(y1-y0);
    const p:Point=[x0+(x1-x0)*f+sin(angle)*(w0+(w1-w0)*f), y,
      z0+(z1-z0)*f+cos(angle)*(d0+(d1-d0)*f)];
    return transform?transform(p,angle,v):p;
  };
}

function rotate(p:Point,angle:number):Point {
  return [p[0]*cos(angle)+p[2]*sin(angle), p[1], p[2]*cos(angle)-p[0]*sin(angle)];
}
function offset(p:Point,q:Point):Point {return [p[0]+q[0],p[1]+q[1],p[2]+q[2]]}
function diff(p:Point,q:Point):Point{return [p[0]-q[0],p[1]-q[1],p[2]-q[2]]}
function normal(a:Point,b:Point):Point{
  const x=a[1]*b[2]-a[2]*b[1],y=a[2]*b[0]-a[0]*b[2],z=a[0]*b[1]-a[1]*b[0];
  const d=Math.hypot(x,y,z)||1;
  return [x/d,y/d,z/d];
}

export type Model = { vertices: Float32Array; indices: Uint16Array; opticsCount:number;
  shoe?: {first:number; count:number; center:Point};
};

export type Sample = 'face'|'top'|'legs'|'shoes';

// Negative red channels select a palette slot in the vertex shader.
// Literal colours stay in [0,1]. Never infer a slot from an RGB match:
// several materials can share a colour without being the same dye.
const base=-1, trim=-2, skin=-3, hair=-4, lensTint=-5;
type Colour=string|typeof base|typeof trim|typeof skin|typeof hair|typeof lensTint;

// Mirror the Studio vertex shader for the track and the static export.
export function braidDye(dye:number,ridge:number,channel:number){
  const glint=channel===0?.09:channel===1?.034:.009;
  return Math.min(1,dye+ridge*(1.01*dye*(1-dye)+glint));
}

export function palette(kit:Look):Float32Array {
  const accent=choices.accent[kit.accent];
  const colours=[choices.fabric[kit.fabric],accent,choices.skin[kit.skin],choices.tint[kit.tint],
    kit.accent===3?'#fb1bcd':accent];
  return new Float32Array(colours.flatMap(value=>{
    const hex=parseInt(value.slice(1),16);
    return [(hex>>16)/255,((hex>>8)&255)/255,(hex&255)/255];
  }));
}

export function sameCut(a:Look,b:Look){
  return a.model===b.model&&a.face===b.face&&a.hair===b.hair&&a.build===b.build&&
    a.top===b.top&&a.legs===b.legs&&a.shoes===b.shoes&&a.accessory===b.accessory;
}

function portraitFit(femme:boolean,face:number){
  const height=femme?8.4:-1.6, depth=femme?4.7:5.8;
  const smile=face===(femme?1:0);
  const breadth=legacyPortrait[face].temple/(femme?.978:1.018);
  const jaw=smile?(femme?-.041:.026):legacyPortrait[face].jaw;
  const unit=(value:number)=>Math.min(1,Math.max(0,value));
  // Coach portraits show a smile. Raise the corners and the cheeks
  // together and open the lip line without stretching the rest of the jaw.
  function expression(x:number,y:number,z:number):Point{
    const side=abs(x),level=y-(femme?161:160),front=unit((z-4)/3);
    const cheek=front*Math.exp(-((side-3.8)**2/4+(level-2.9)**2/4));
    const corner=front*Math.exp(-((side-2.46)**2/2.5+level*level/2));
    const lip=front*Math.exp(-(x*x/5+level*level/1.5));
    const brow=front*Math.exp(-((side-1.75)**2/3+(y-168.58)**2/1.08));
    const tail=front*Math.exp(-((side-4.6)**2/1.25+(y-169.6)**2/1.45));
    // Each coach leads with one cheek. Lift the inner brow clear of the
    // eye while keeping the lid geometry aligned to its portrait landmarks.
    const sweep=(femme?.49:.58)+x*(femme?-.033:.041);
    const lift=sweep*corner+.33*cheek+lip*(.196+(femme?.079:.109)*Math.tanh(level*2.6));
    return [x*(1+corner*.154+lip*.218+brow*.047),y+lift+(femme?.24:.59)*brow-.077*tail,
      z+.23*cheek-.26*corner-.146*lip-.21*brow];
  }
  function fit(x:number,y:number,z:number,direction:Point){
    const width=breadth*(1+jaw*Math.exp(-((y-158)**2)/18));
    let p:Point=[x*width,y,z];
    direction[0]/=width;
    if(smile&&z>4&&y>155&&y<174){
      // Transform a local tangent frame with the smile so light follows
      // the cheeks and lips, including when viewed from the side.
      const across=normal(direction,abs(direction[1])>.9?[1,0,0]:[0,1,0]);
      const along=normal(direction,across);
      const moved=expression(...p);
      const tangent=([a,b,c]:Point)=>diff(expression(p[0]+a*.01,y+b*.01,z+c*.01),moved);
      direction=normal(tangent(across),tangent(along));
      p=moved;
    }
    return {p,direction};
  }
  return {height,depth,breadth,smile,fit};
}

// Apply the same expression once to a newly decoded gallery body. Keep the
// continuous original neck. RHF1 extraction still reads the neutral surface.
export function poseStudy(model:Model,kit:Look){
  const {height,depth,fit}=portraitFit(kit.model===1,kit.face);
  const v=model.vertices;
  for(let i=0;i<v.length;i+=stride){
    if(v[i+11]!==13)continue;
    const y=v[i+1]+height;
    if(y<151)continue;
    const {p,direction}=fit(v[i],y,v[i+2]-depth,[v[i+3],v[i+4],v[i+5]]);
    v[i]=p[0];v[i+1]=p[1]-height;v[i+2]=p[2]+depth;
    const length=Math.hypot(...direction)||1;
    for(let k=0;k<3;k++)v[i+3+k]=direction[k]/length;
  }
}

function bodyRatios(kit:Look){
  const femme=kit.model===1;
  const size=[.91,1,1.11][kit.build], breadth=size*(femme?.884:1.08);
  const fit=1+(size-1)*.52, shoulder=fit*(femme?.83:1.035);
  return {femme,size,breadth,fit,shoulder};
}

// Share the actual centreline with the offline proportion checks. The
// lower arm turns gradually through the elbow instead of stepping in Z.
export function relaxedArm(kit:Look,s:number){
  const {femme,size,breadth,shoulder}=bodyRatios(kit);
  return (x:number,y:number,z:number):Point=>{
    const cx=s*(y>=117?21.15+(143-y)*.255:27.78+(117-y)*.095);
    const cz=y>=117?.3-(143-y)*.14:-3.34+(117-y)*.34+s*.86*Math.min(1,(117-y)/8);
    const wrist=Math.min(1,Math.max(0,(103-y)/15));
    const reach=cx*breadth+x*shoulder-.56+(femme?s*1.35*Math.min(1,Math.max(0,(126-y)/26)):0);
    const lift=Math.min(1,Math.max(0,(145-y)/38));
    const bend=Math.max(0,115-y)/34;
    const cap=Math.exp(-((y-138)**2)/64);
    // The positive side rests lower. Carry it forward through the
    // elbow and leave space for the glove alongside the waistband.
    const elbow=Math.exp(-((y-122)**2)/111);
    const mid=Math.min(1,Math.max(0,(119-y)/18));
    const balance=s>0?1.35*elbow-(femme?2.52:2.74)*mid*mid*(3-2*mid):0;
    const forward=s>0?(femme?2.33:1.41)*Math.exp(-((y-114)**2)/60):0;
    return [balance+reach-wrist*(femme?1.33:3.64+14*(size-1))*s+lift*s*1.55+wrist*.12*x,
      y-1.33*s+1.5*bend+cap*1.55,
      z*(femme?.9:1)+cz+(s>0?(femme?1.96:2.78):3.36)*lift+forward+bend*4.18+wrist*.14*z];
  };
}

export type Stance='idle'|'welcome';
// Half-open vertex ranges in the full Studio mesh. The contact quad
// (finish 9) precedes each shoe. All centres are in fitted Studio cm.
export type SideAnchors={
  sign:number; arm:number; leg:number; shoe:number; end:number;
  shoulder:Point; elbow:Point; wrist:Point; hip:Point; knee:Point; ankle:Point;
};

export function sprintModel(kit:Look,head?:Model):{model:Model;sides:SideAnchors[]}{
  const sides:SideAnchors[]=[];
  const model=buildModel(kit,undefined,'idle',head,sides);
  // Apply the same post-fit as pack(), without adding marker vertices
  // to the live mesh or consuming any of its 16-bit index budget.
  if(head){
    const keys=['shoulder','elbow','wrist','hip','knee','ankle'] as const;
    const markers=new Float32Array(sides.length*keys.length*stride);
    let p=0;
    for(const side of sides)for(const key of keys){
      markers.set(side[key],p);
      markers[p+11]=key==='shoulder'||key==='elbow'||key==='wrist'?3*16:0;
      p+=stride;
    }
    fitBody(markers,kit);
    p=0;
    for(const side of sides)for(const key of keys){
      side[key]=[markers[p],markers[p+1],markers[p+2]];
      p+=stride;
    }
  }
  return {model,sides};
}

export function tailor(kit:Look, sample?:Sample, stance:Stance|'sprint'|'gallery'='idle',head?:Model):Model {
  return buildModel(kit,sample,stance,head);
}

function buildModel(kit:Look,sample:Sample|undefined,stance:Stance|'sprint'|'gallery',head?:Model,sides?:SideAnchors[]):Model {
  // The replay supplies its own neck, head pose and moving tail joint.
  // The offline gallery bake requests only fitted hair and accessories.
  // It already owns the continuous CC0 head, neck and body.
  const gallery=stance==='gallery'&&sample==='face';
  const sprint=gallery||stance==='sprint'&&sample==='face';
  // Only this build owns the work buffers. Smaller initial allocations
  // keep a single catalogue tile well below the full athlete budget.
  const budget=65535;
  let capacity=sample?({face:24576,top:8192,legs:6144,shoes:5120})[sample]:budget;
  let vertices=new Float32Array(capacity*stride),indices=new Uint16Array(capacity*6);
  let vertexCount=0,indexCount=0;
  function reserve(count:number){
    if(count>budget)throw Error('Vertex budget');
    capacity=Math.min(budget,Math.max(count,capacity*2));
    const v=new Float32Array(capacity*stride),t=new Uint16Array(capacity*6);
    v.set(vertices.subarray(0,vertexCount*stride));
    t.set(indices.subarray(0,indexCount));
    vertices=v;
    indices=t;
  }
  const {femme,size,breadth,fit,shoulder}=bodyRatios(kit);
  const shield=hasVisor(kit.accessory);
  const hoodie=kit.top===3, shell=kit.top===4, varsity=kit.top===5;
  const fitted=kit.top===6, crew=kit.top===7;
  const jacket=kit.top===0 || varsity || fitted, team=kit.top===2 || hoodie || crew;
  const cargo=kit.legs===4, jog=kit.legs===2 || cargo, shorts=[1,3,6].includes(kit.legs);
  const capri=kit.legs===7, split=kit.legs===3, basket=kit.legs===6;
  let shoe:Model['shoe'];
  let opticsCount=0;
  function pack(){
    // Move the eyewear prefix during the final copy. The remaining
    // offsets, including the inspection range of the right shoe, stay put.
    const triangles=new Uint16Array(indexCount);
    if(opticsCount){
      const end=eyewearStart+opticsCount;
      triangles.set(indices.subarray(eyewearStart,end));
      triangles.set(indices.subarray(0,eyewearStart),opticsCount);
      triangles.set(indices.subarray(end,indexCount),end);
    }else triangles.set(indices.subarray(0,indexCount));
    if(fittedHead&&!sample)fitBody(vertices.subarray(0,vertexCount*stride),kit,greet);
    return {vertices:vertices.slice(0,vertexCount*stride),indices:triangles,shoe,opticsCount};
  }
  // The catalogue visits the same pattern definitions but only tessellates
  // the requested garment. Keep the athlete and every unrelated part out.
  let panel:Sample|'body'='face';
  let joint=0;
  let pose=(p:Point)=>p;

  function surface(fn:Surface, color:Colour, finish:number, m:number, n:number, limit=PI) {
    if(sample && (panel!==sample || (sample!=='face'&&finish===dermis)))return;
    if(sample){
      // A lock of hair is only a few pixels wide on this 112 px target.
      // Keep every lock and its curvature, simplify its cross-section.
      if(finish===fibre){
        m=Math.min(m,Math.max(4,Math.ceil(m*.55)));
        // Retain the crossings of long plaits in the rotating gallery.
        if(!gallery||n<30)n=Math.min(n,Math.max(4,Math.ceil(n*.55)));
      }else if(m>24)m=Math.ceil(m*.75);
    }
    // Each (m+1) by (n+1) grid needs exactly 6*m*n indices. Checking
    // the vertex capacity before the first write also bounds the indices.
    const start=vertexCount,width=m+1,end=start+width*(n+1);
    if(end>capacity)reserve(end);
    const v=vertices,t=indices;
    let cursor=start*stride,triangle=indexCount;
    const hex=typeof color==="string"?parseInt(color.slice(1),16):0;
    const r=typeof color==="number"?color:(hex>>16)/255, g=((hex>>8)&255)/255, b=(hex&255)/255;
    // Save the distance to the actual hairline in the face's unused red
    // channel. Compute one height per column, before the head pose and jaw lift.
    const roots=finish===face?Array.from({length:width},(_,j)=>
      168.5+11.35*cos(.01+.982*hairline(limit*(2*j/m-1)))):undefined;
    // Turn the seam towards the inner arm. The palm-up gesture also
    // rotates the upper sleeve, so its transfer needs its own angle.
    const shift=finish===sleeve&&hoodie?(pose(fn(0,.5))[0]<0?(greet?.31:-.92):.92):0;
    const points:Point[]=[];
    for(let i=0;i<=n;i++)for(let j=0;j<=m;j++)points.push(pose(fn(limit*(2*j/m-1)+shift,i/n)));
    const legPanel=(jog||shorts)&&finish===trouser;
    const side=points[0][0]>1.5?1:-1;
    for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
      const k=i*width+j, at=start+k;
      const du=diff(points[k+(j<m?1:limit===PI?1-m:0)],points[k-(j?1:limit===PI?1-m:0)]);
      const dv=diff(points[k+(i<n?width:0)],points[k-(i?width:0)]);
      const [x,y,z]=points[k], [nx,ny,nz]=normal(dv,du);
      // Preserve the front logo at its native width. Continue the plain
      // fabric over the inner leg instead of repeating the outside stripe.
      const u=j/m;
      const tex=finish===face?portraitU(u):
        legPanel&&(u-.5)*side<0?.5-side*Math.min(.083,abs(u-.5)):u;
      // The folded return faces the opposite leg, not the studio lights.
      const folded=finish===trouser&&y>=81&&abs(x-1.5)<.8;
      const red=roots?Math.min(1,Math.max(0,.25+.36*(roots[j]-headRings[i][0]))):r;
      // Skin reads its colour from the palette. The spare green
      // channel carries contact shading at gloves and inside the hood.
      let shade=finish===dermis&&joint===3&&panel==='body'?
        .42*Math.max(0,1-3*i/n)+.15*abs(cos(tau*u))**4:g;
      if(!sample&&hoodie&&panel==='face'&&joint===1&&finish===dermis){
        const edge=152.3-1.86*Math.max(0,cos(tau*(u-.5)))**2;
        const contact=unit((edge+3.1-y)/3.5);
        shade=.76*contact*contact;
      }
      let lipU=tex,lipV=i/n;
      if(finish===face&&smile){
        const band=Math.max(0,1-((lipV-.76)/.137)**2)*Math.max(0,1-((tex-.5)/.263)**2);
        lipU-=(tex-.5)*.104*band;
        lipV-=(lipV-.76)*.15*band;
      }
      v[cursor++]=x;v[cursor++]=y;v[cursor++]=z;
      v[cursor++]=folded?0:nx;v[cursor++]=folded?0:ny;v[cursor++]=folded?Math.sign(z):nz;
      v[cursor++]=red;v[cursor++]=shade;v[cursor++]=b;
      v[cursor++]=lipU;v[cursor++]=lipV;v[cursor++]=finish+joint*16;
      if(i&&j){
        t[triangle++]=at-width-1;t[triangle++]=at-1;t[triangle++]=at-width;
        t[triangle++]=at-width;t[triangle++]=at-1;t[triangle++]=at;
      }
    }
    vertexCount=end;
    indexCount=triangle;
  }
  function cut(rows:Ring[],color:Colour,finish=0,m=18,n=12,transform?:Shape){
    surface(pattern(rows,transform),color,finish,m,n);
  }
  function round(x:number,y:number,z:number,w:number,h:number,d:number,color:Colour,finish=0,m=12,n=8){
    surface((u,v)=>[x+w*sin(u)*sin(.01+v*(PI-.02)),y+h*cos(v*PI),z+d*cos(u)*sin(.01+v*(PI-.02))], color, finish,m,n);
  }
  // Sweep tubes around a centreline. Radius is allowed to taper to a point.
  function strand(from:Point,to:Point,r:number,color:Colour,finish=0,bend:Point=[0,0,0],end=r,steps=6){
    const path=diff(to,from), ortho=normal(path,abs(path[1])>abs(path[0])?[1,0,0]:[0,1,0]), right=normal(path,ortho);
    surface((u,v)=>{
      const s=sin(PI*v), radius=r+(end-r)*v;
      function at(i:number){return from[i]+path[i]*v+bend[i]*s+(cos(u)*ortho[i]-sin(u)*right[i])*radius}
      return [at(0),at(1),at(2)];
    },color,finish,7,steps);
  }
  // The two hero portraits smile. Match the raised cheeks and lip seam
  // to the corresponding atlas rows. The other cuts have a resting mouth.
  const fittedHead=gallery||!!head&&(!sample||sample==='face');
  const {height:eyeHeight,depth:eyeDepth,breadth:breadthAtTemple,smile,fit:fitFace}=portraitFit(femme,kit.face);
  const cranium=legacyPortrait[kit.face].cranium*(femme?.977:1);
  const jaw=legacyPortrait[kit.face].chin*(femme?.83:.91);
  const angleWeight=kit.face===0&&femme?.35:legacyPortrait[kit.face].corner;
  function jawFit(x:number,y:number,z:number){
    // Pull the rear jaw up to the ear, keeping a continuous arch beneath
    // the chin. v still runs from crown to chin on the original atlas.
    const f=Math.min(1,Math.max(0,(165-y)/9));
    const taper=f*f*(3-2*f);
    // Base the lift on physical depth. At the tiny last ring under
    // the jaw, angles still span 360° but the vertices nearly coincide.
    // Lower the mandibular angle under the ear and flatten the forward
    // chin on the angular cut. Work in physical coordinates so the rear
    // seam, the closing ring and the face atlas remain continuous.
    const corner=Math.exp(-((y-158.2)**2)/6.5);
    const jawline=taper*(.22+.15*(8.91-z))-angleWeight*corner*Math.min(1,abs(x)/5.7);
    // The narrow head already reduces the entire skull. Keep enough
    // fullness at the mandibular angle for a continuous jaw to chin.
    const width=cranium*(1+(jaw-1)*taper*(kit.face===2?.59:1)+angleWeight*.043*corner);
    return {taper,jawline,width};
  }
  // Sculpted skull. Localised displacements form cheekbones and recessed
  // orbital plates without putting a second opaque mask over the head.
  joint=2;
  // Confident upward gaze, chin slightly forward over the collarbone.
  const greet=stance==='welcome'&&hoodie&&!sample;
  // Tilt the whole head at the base of the jaw, then pitch about the ears.
  const roll=.234, pitch=.138;
  pose=([x,y,z])=>{
    // Match head breadth to the distance between crown and chin.
    // Apply at the hinge so the ear, temples, hair and visor follow.
    if(!fittedHead)x*=femme?.95:.936;
    if(gallery)return [x,y-eyeHeight,z+eyeDepth];
    if(sprint)return [x,y,z];
    const lift=fittedHead?.023:.097;
    if(!greet)return offset(rotate([x*1.015,y+lift*z,z-lift*(y-166)],.212),[-1.28,-.87,2.21]);
    const height=(y-156)*1.04, depth=z*1.08;
    const rise=height*cos(roll)-x*sin(roll);
    return offset(rotate([x*cos(roll)*1.123+height*sin(roll),
      166+(rise-10)*cos(pitch)-depth*sin(pitch),depth*cos(pitch)+(rise-10)*sin(pitch)],.056),[-1.44,.83,3.53]);
  };
  // The fitted head carries the coach's ears, eyes and portrait projection.
  // Keep the shared pose, then fit each modular part in the same local space.
  const hinge=pose;
  const unit=(value:number)=>Math.min(1,Math.max(0,value));
  const accessoryWidth=breadthAtTemple*(femme?.955:1)/cranium;
  if(fittedHead&&head&&!gallery){
    // The asset and Studio both use cm. Anchor the eyes to the visor and
    // keep only complete skin triangles above the base of the neck.
    const source=head.vertices, triangles=head.indices;
    const remap=new Uint16Array(source.length/stride);
    const floor=151-eyeHeight;
    const pivot=hinge([0,0,0]);
    const keep=(i:number)=>source[i*stride+11]===13&&source[i*stride+1]>=floor;
    function append(i:number){
      if(remap[i])return remap[i]-1;
      if(vertexCount===capacity)reserve(capacity+1);
      const a=i*stride, out=vertexCount*stride;
      const x=source[a], y=source[a+1]+eyeHeight, z=source[a+2]-eyeDepth;
      // Tuck the seam into the animated collar, higher at the nape.
      // Turn the normals down under the jaw without changing the portrait.
      const back=unit((5-z)/6);
      const drop=unit((157+5*back-y)/(3.2+2.2*back));
      const throat=drop*drop*(3-2*drop);
      const {p,direction}=fitFace(x,y,z,[source[a+3],source[a+4],source[a+5]]);
      const q=hinge([p[0]*(1-.83*throat),p[1],p[2]*(1-.82*throat)]);
      const under=unit((x*x+z*z)/32)*drop*(1-drop);
      direction[1]-=4*under;
      const n=diff(hinge(direction),pivot);
      const length=Math.hypot(...n)||1;
      for(let k=0;k<3;k++){
        vertices[out+k]=q[k];
        vertices[out+3+k]=n[k]/length;
      }
      for(let k=6;k<=10;k++)vertices[out+k]=source[a+k];
      vertices[out+11]=13+16*joint;
      remap[i]=++vertexCount;
      return vertexCount-1;
    }
    for(let i=0;i<triangles.length;i+=3){
      const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
      if(!keep(a)||!keep(b)||!keep(c))continue;
      const x=append(a),y=append(b),z=append(c);
      indices[indexCount++]=x;indices[indexCount++]=y;indices[indexCount++]=z;
    }
  }
  if(fittedHead){
    // Follow the new earlobe even when the welcome pose tilts the head.
    pose=([x,y,z])=>{
      const stud=(femme?7.32:7.51)*breadthAtTemple;
      const hang=greet?.29*Math.max(0,162-y):0;
      return hinge([x*stud/(9.19*cranium)+Math.sign(x)*hang,y+.49,z-.83]);
    };
  }else cut(headRings,
    white,face,112,headSteps,([x,y,z],a)=>{
      const {taper,jawline,width}=jawFit(x,y,z);
      const angle=Math.max(0,cos(a));
      if(angle>0){
        const hill=(at:number,height:number,w:number,h:number)=>Math.exp(-pow((abs(x)-at)/w,2)-pow((y-height)/h,2));
        // Iris centre at u=.5 ± .12, v=.49. Let the lids arc over a
        // rounded eye inside the socket and leave space below the brow.
        const eye=abs(x)-3.21;
        const arch=.61-.15*eye*eye+.09*eye;
        const orbital=hill(3.18,168.55,2.87,.92)*(femme?.46:.64)
          -hill(3.29,166.91,2.37,1.33)*1.02+hill(3.21,167.01,1.48,.89)*.71
          +hill(3.21,167.03+arch,1.55,.33)*.16-hill(3.21,167.44+arch,1.63,.34)*.13
          +hill(3.21,166.53,1.62,.35)*.095+hill(4.46,164.44,2.81,1.81)*.57
          -hill(5.49,161.28,2.39,1.83)*.36;
        // Narrow bridge, softly rounded tip and projecting alae. The
        // small indentation under each wing meets its painted nostril.
        const nose=hill(0,165.18,1.14,3.12)*(femme?1.22:1.48)
          +hill(0,163.47,1.14,1.04)*(femme?1.53:1.73)+hill(1.39,163.10,.65,.66)*.79
          -hill(1.02,162.72,.44,.36)*.34+hill(0,162.66,.54,.57)*.46;
        // Shape the philtrum and Cupid's bow above the painted lip seam.
        // The corners turn upwards but recede into the cheek plane.
        const line=160.27+(smile?.062:.034)*x*x;
        const grin=smile ?
          hill(4.61,162.59,1.93,1.46)*.46-hill(3.62,161.24,.47,.61)*.29
          +hill(1.18,line+.55,1.95,.42)*.27+hill(.76,line-.74,1.62,.45)*.24
          -hill(.74,line,1.79,.48)*.21 : 0;
        const lip=hill(.52,161.64,.48,.94)*.22+hill(0,160.44,2.92,1.31)*.32
          +hill(.66,line+.39,1.46,.43)*.41+hill(0,line-.44,1.99,.52)*(femme?.58:.51)
          -hill(0,line,2.36,.24)*.19-hill(2.82,160.54,.64,.64)*.26
          -hill(0,159.02,2.09,.48)*.21;
        const chin=hill(0,157.43,3.03,1.17)*(femme?.28:.46)
          +angleWeight*hill(1.29,157.28,2.05,1.14)*.24;
        z+=Math.min(1,angle*2)*(orbital+nose+lip+grin+chin-(femme?taper*.72:0))*Math.min(1,(y-154.52)*1.68);
      }
      return [x*width,y+jawline,z];
    });
  for(const s of [-1,1]){
    // Roll the helix back towards the skull. The outer rim projects
    // behind the tragus and the lobule turns towards the jaw.
    if(!fittedHead)surface((u,v)=>{
      const back=Math.max(0,(v-.68)/.32);
      const r=(v-Math.max(0,v-.62)**2/.36)/.71-.27*back*back;
      const h=r*cos(u), f=s*r*sin(u);
      const bulge=(x:number,y:number,w:number,d:number)=>Math.exp(-((f-x)**2)/(w*w)-((h-y)**2)/(d*d));
      const rim=Math.exp(-((v-.66)**2)/.012)*(.53-.51*bulge(.88,-.18,.5,.53));
      const bowl=.73-.32*bulge(.22,-.12,.35,.25);
      const fold=.44*bulge(-.4+.78*h*h,.04,.19,.51)+.35*bulge(.07,.44-.23*f,.38,.13)
        +.24*bulge(-.26,.55,.135,.25);
      const tragus=.5*bulge(.59,-.16,.245,.17)+.36*bulge(.1,-.5,.29,.15);
      const lobe=bulge(.02,-.86,.71,.29);
      const relief=bowl+rim*(1-.95*lobe)+fold+tragus+.34*lobe
        -(1.42-.19*h)*back**1.6+.22*h-.42*f-.39*bulge(.94,-.05,.22,.66);
      return [s*(8.42*cranium+relief),164.67+3.08*h+.09*h*h+.36*back*bulge(0,-.67,.87,.49),
        .26+1.83*f*(1+.26*h)-.54*h-.16*lobe];
    },skin,dermis,36,22);
    if(kit.accessory===4 || (shield&&femme)){
      const radius=(kit.accessory===4?3.52:2.94)*(greet?.87:1);
      const gold='#ffbd30';
      round(s*9.19*cranium,161.97,.49,.59,.65,.53,gold,metallic);
      surface((a,v)=>{
        const t=tau*v, r=radius+.33*cos(a);
        if(greet){
          // Counter the tilt at the stud so the hoop hangs below the lobe.
          const drop=radius-r*cos(t), swing=r*sin(t);
          return [s*9.19*cranium+.77*swing+sin(roll)*drop-.21*sin(a),
            162-cos(roll)*drop+.21*swing,.49+.63*swing+.26*sin(a)+sin(pitch)*drop];
        }
        return [s*(9.26*cranium+.64*r*sin(t)),162-radius+cos(t)*r,.47+.78*r*sin(t)+.32*sin(a)]
      },gold,metallic,7,24);
    }
  }
  const braids=kit.hair===5, knot=kit.hair===6;
  const short=kit.hair===3, buzz=kit.hair===4, tail=kit.hair===2||braids||knot, curls=kit.hair===1;
  // Fit the fade to the same skull sections as the face. The temples
  // recede before the sideburn, and the back follows the nape.
  const cropped=buzz||short||kit.hair===0;
  function hairline(a:number){
    const fade=.5-.5*cos(a);
    const temple=Math.exp(-(((abs(a)-.86)/.32)**2));
    const sideburn=Math.exp(-(((abs(a)-1.27)/.16)**2));
    return 1.074+1.426*fade+.021*cos(5*a)+.019*sin(7*a)+.008*cos(16*a)+.004*sin(27*a)
      -.108*temple+.169*sideburn+.021*sin(2*a);
  }
  function scalp(a:number,v:number):Point{
    const h=.01+v*hairline(a);
    const size=buzz?.984:1.034;
    const capY=168.5+11.35*cos(h)*size;
    const capX=9.31*size*sin(h), capZ=11.2*size*sin(h);
    if(h<=.6)return [cranium*capX*sin(a),capY,-1.1+capZ*cos(a)];
    const y=168.5+11.35*cos(h);
    const [,w,d,,z=-1.1]=headSection(y);
    const sheen=cropped?.007*sin(39*a+v*5):.04*sin(18*a+v*2);
    const radius=(buzz?.38:tail?.68:.92)*(1-.8*v**5)+sheen-.35*v**21;
    const t=Math.min(1,(h-.6)/.31), blend=t*t*(3-2*t);
    const width=capX+(w+radius-capX)*blend;
    const depth=capZ+(d+radius-capZ)*blend;
    // Fit the fade against the same rising jaw as the face, including
    // the part behind the ear where the neck would otherwise cut across.
    const fit=jawFit(w*sin(a),y,z+d*cos(a));
    return [fit.width*width*sin(a),capY+(y-capY)*blend+fit.jawline,-1.1+(z+1.1)*blend+depth*cos(a)];
  }
  if(fittedHead)pose=([x,y,z])=>{
    // Fit the existing fade and strands to the crown. Sweep the loose
    // braid past the brow, blending the offset across neighbouring rings.
    const envelope=Math.exp(-(((y-177)/6.5)**2));
    const sweep=braids?unit(z-3.5)*unit(x-6.5):0;
    const width=accessoryWidth*(femme?.91:.89)*(1+.068*envelope);
    const depth=z*(femme?.95:.983)+.46-.39*unit((-z-5)/6);
    const crown=envelope*(femme?.41:.87)*Math.min(1,Math.max(-.36,z*.35));
    return hinge([x*width+1.42*sweep*unit((174-y)/5),y*.90+16.6+1.39*envelope,
      depth+crown+1.32*sweep*unit((173-y)/5)]);
  };
  surface(scalp,hair,cropped?crop:fibre,112,28);
  if(tail){
    // Carry the combed sections along the skull and gather into the cuff.
    // Interpolate directions first so a short head cannot expose a shelf
    // of floating strands at the temple or behind the crown.
    for(let i=0;i<34;i++){
      const phase=i*2.39, a=i/33*2.72-1.36+.017*sin(phase);
      const edge=hairline(a), side=sin(a), sweep=Math.tanh((a+.28)*4);
      let previousV=-1, center:Point, turn=0, h=0;
      surface((u,v)=>{
        if(previousV!==v){
          const start=edge*(.988-.014*sin(phase));
          const x=(1-v)*side*sin(start)+v*.28*side+sin(PI*v)*(.15*sweep+.032*sin(phase));
          const y=(1-v)*cos(start)+v*.69;
          const z=(1-v)*cos(a)*sin(start)-v*.84;
          turn=Math.atan2(x,z);
          h=Math.atan2(Math.hypot(x,z),y);
          center=scalp(turn,(h-.01)/hairline(turn));
          previousV=v;
        }
        const t=Math.max(0,(v-.71)/.29), blend=t*t*(3-2*t);
        const tip=Math.min(1,v*7);
        const width=tip*(.78+.11*cos(phase))*(1-.42*v);
        const out=width*(.06+.48*cos(u)+.075*sin(phase+v*21))-.19*(1-tip);
        // The tangent turns across latitude on the way into the cuff.
        // Keep the broad section across the part instead of edge-on.
        const across=width*sin(u), roll=side*(1.34+.16*sin(phase));
        const sideways=cos(roll)*across, rise=sin(roll)*across;
        return [(center[0]+cos(turn)*sideways+sin(turn)*(out*sin(h)-rise*cos(h)))*(1-blend)+2.82*side*blend,
          (center[1]+out*cos(h)+rise*sin(h))*(1-blend)+179*blend,
          (center[2]-sin(turn)*sideways+cos(turn)*(out*sin(h)-rise*cos(h)))*(1-blend)-10*blend];
      },hair,fibre,7,16);
    }
    // Pull narrow combed sections from the nape into the same tie. Each
    // profile follows the scalp up to the crown, then tucks under the cuff.
    for(let i=0;i<22;i++){
      const side=i<11?-1:1, root=1.18+i%11*.183;
      const radius=.73+.16*cos(i*2.37);
      let previousV=-1, center:Point;
      surface((u,v)=>{
        const theta=side*(root+(PI-root)*v*.49);
        if(previousV!==v){
          center=scalp(theta,.955-.69*v);
          previousV=v;
        }
        const t=Math.max(0,(v-.48)/.52), blend=t*t*(3-2*t);
        const w=radius*(.24+.76*Math.min(1,v*8))*(1-.32*v);
        const out=w*(.08+.39*cos(u))-.25*(1-Math.min(1,v*6));
        const x=center[0]+sin(theta)*out+cos(theta)*sin(u)*w;
        const z=center[2]+cos(theta)*out-sin(theta)*sin(u)*w;
        return [x*(1-blend)+side*(2.65-.22*(i%11))*blend,
          (center[1]+out*(.08+v))*(1-blend)+179*blend,
          z*(1-blend)-10*blend];
      },hair,fibre,5,11);
    }
  }
  if(braids){
    // The plait framing the forehead starts above the left ear. Follow
    // the hairline across all three skulls before freeing the tip.
    const gold='#ffc450';
    // Carry both twists and the crimped band in the same frame so the
    // jewellery stays normal to the curve, including at the crown.
    function rope(path:(v:number)=>Point,axis:Point,turns:number,phase:number,radius:number,steps:number,cuff:number){
      // Ten three-strand plaits leave room for the crossings even in
      // the heaviest outfit. Keep the original two-strand fallback.
      if(fittedHead&&!sample)steps=Math.round(steps*1.24);
      let last=-1, center:Point, side:Point, cross:Point;
      const roll=(v:number)=>phase+turns*tau*(axis[0]===1?.56*v+.44*v**1.72:fittedHead?.62*v:v);
      const sweep=(v:number,x:number,y:number):Point=>{
        if(last!==v){
          // Central differences over one ring smooth the turn above the tie.
          const step=1/steps;
          const a=path(Math.max(0,v-step)),b=path(Math.min(1,v+step)),p=path(v);
          center=[p[0]*.5+(a[0]+b[0])*.25,p[1]*.5+(a[1]+b[1])*.25,p[2]*.5+(a[2]+b[2])*.25];
          const tangent=diff(b,a);
          cross=normal(tangent,axis);
          side=normal(cross,tangent);
          last=v;
        }
        return offset(center,[side[0]*x+cross[0]*y,side[1]*x+cross[1]*y,side[2]*x+cross[2]*y]);
      };
      for(const sign of (fittedHead?[0,1,2]:[-1,1])){
        const first=vertexCount;
        surface((a,v)=>{
          const crown=fittedHead&&axis[0]===1?.13*Math.max(0,1-v*2.4):0;
          const taper=radius*(1+crown-.11*v-.86*v**37)*(v===0?.08:1);
          const twist=roll(v);
          if(fittedHead){
            // Three offsets on a figure eight alternate over and under.
            const t=twist+sign*tau/3;
            const x=.573*cos(t)+.608*sin(a),y=.31*sin(2*t)+.622*cos(a);
            const lean=.57*sin(phase+v*9);
            return sweep(v,taper*(x*cos(lean)+y*sin(lean)),taper*(y*cos(lean)-x*sin(lean)));
          }
          return sweep(v,taper*(sign*.38*cos(twist)+.77*sin(a)),taper*(sign*.38*sin(twist)+.77*cos(a)));
        },hair,fibre,5,steps);
        // Save the outward-facing ridge of each interwoven strand in a
        // spare dye channel. Light falls off where strands meet.
        for(let k=first*stride;k<vertexCount*stride;k+=stride){
          if(fittedHead){
            const t=roll(vertices[k+10])+sign*tau/3,a=tau*vertices[k+9];
            vertices[k+7]=unit(.5-.5*(cos(t)*sin(a)+.68*sin(2*t)*cos(a)));
          }else vertices[k+7]=.5-.5*sign*sin(tau*vertices[k+9]+roll(vertices[k+10]));
        }
      }
      if(cuff>0){
        surface((a,v)=>{
          const t=Math.min(1,Math.max(0,1.4*v-.2));
          const r=radius*(.18+Math.min(1,Math.min(v,1-v)*7)*((fittedHead?1.03:1.01)-.11*cuff+.09*cos(3*PI*t)**4));
          return sweep(cuff+t*.021,r*sin(a),r*cos(a));
        },gold,metallic,9,7);
      }
    }
    const fringe=(v:number):Point=>{
      const t=Math.min(1,v/.74), turn=-1.46+2.57*t;
      const p=scalp(turn,.965+.023*sin(t*6));
      const fall=Math.max(0,(v-.74)/.26);
      return [p[0]+sin(turn)*.88+fall*3.96,p[1]+.61*(1-t*t)-fall*10.71,
        p[2]+cos(turn)*.92+fall*3.54];
    };
    rope(fringe,[0,.39,1],7.41,.4,1.36,52,.91);
    rope(v=>{
      const turn=-1.44+2.68*v;
      const p=scalp(turn,.79+.021*sin(v*6));
      return [p[0]+sin(turn)*.85,p[1]+.84,p[2]+cos(turn)*.8];
    },[0,1,0],6.8,.3,1.14,42,0);

    // A high arc near the tie then a fuller wave clearing the hood.
    // Fill the centre so light only passes between the individual tips.
    round(0,177,-7,3.88,3.81,4.94,hair,fibre);
    round(0,179,-10,4.48,3.74,2.21,gold,metallic,22,12);
    if(sprint)joint=3;
    const away=(y:number,z:number)=>{
      const t=Math.min(1,Math.max(0,(175-y)/15));
      const limit=26.15+7.2*Math.exp(-((y-149)**2)/158);
      // Bring the ends back towards the shoulder blades below the hood.
      const fall=fittedHead&&!sprint?unit((144-y)/38):0;
      return z-.5*Math.log1p(Math.exp(2*(z+limit)))*t*t*(3-2*t)+
        (greet?14.2:femme?5.1:2.3)*fall*fall*(3-2*fall);
    };
    const flow=(v:number):Point=>[
      3.1*sin(v*7)*v+7.4*v**2-1.1*sin(PI*v),
      179+13.84*sin(PI*v*2.1)*Math.exp(-v*3.66)-74*v**1.71,
      -10-16*(1-Math.exp(-v*4.2))-6.1*sin(PI*v**1.29)**4+3.4*Math.exp(-((v-.29)**2)/.016)];
    surface((a,v)=>{
      const p=flow(v);
      const width=(1.95+(fittedHead?5.72:4.5)*sin(PI*v)**.75)*(1-v**7)*(1+.12*cos(7*a+v*33));
      return [p[0]+width*sin(a),p[1],away(p[1],p[2]+width*.48*cos(a))+1.71];
    },hair,fibre,13,16);
    const bands=fittedHead?[0,.77,0,.52,0,.27,.82,0,.68,0]:[0,.77,0,.52,0,.27,.82,0,.68,0,.41,0,.9];
    for(let i=0;i<bands.length;i++){
      const u=i*tau/bands.length;
      const path=(v:number):Point=>{
        const p=flow(v), f=1-Math.exp(-v*9);
        const spread=2.5+(fittedHead?7.43:8.12)*f-3.5*v**4;
        const x=p[0]+sin(u)*spread+1.45*sin(10.1*v+2*u)*f;
        const y=p[1]+(1.34+3.85*sin(PI*v))*cos(u)+v*v*(7*cos(3*u)+4*sin(7*u));
        const z=p[2]+(1.2+4.05*f)*cos(u)+sin(10*v+3*u)*f*1.5;
        // Allow for the head turning in idle. Ease each lock around
        // the raised hood instead of clipping it to a flat back plane.
        return [x,y,away(y,z)+.98*cos(u)*f];
      };
      rope(path,[1,0,0],fittedHead?6.32+.37*sin(u*3):8.74,2*u,fittedHead?2.82+.166*cos(u*2):2.76,54,bands[i]);
    }
  }else if(kit.hair===7){
    for(const side of [-1,1]){
      round(side*6.9,178.5,-3.1,4.5,4.9,4.5,hair,fibre,22,18);
      round(side*6.9,175.3,-3.1,3.8,.65,3.8,trim,metallic);
    }
  }else if(kit.hair===8){
    for(let i=0;i<11;i++){
      const a=i*.219-1.11;
      for(const side of [-1,1]){
        strand([side,168+9*cos(a),10*sin(a)],[1.3*side,168+18*cos(a),16*sin(a)-4],
          2.08,hair,fibre,[0,1.8,1.6],.01,10);
      }
    }
  }else if(kit.hair===9){
    for(let i=0;i<24;i++){
      const a=1.04+4.2*i/23;
      strand([6*sin(a),175,6*cos(a)],[9*sin(a),155+1.7*sin(i*2.35),9*cos(a)],
        2.63,hair,fibre,[3.2*sin(a),3,3.2*cos(a)],.36,12);
    }
  }else if(knot){
    round(0,177.8,-8,5.67,5.75,6.41,hair,fibre,22,18);
    for(let i=0;i<12;i++){
      const u=i*tau/12;
      strand([4.3*sin(u),176,-8+4.5*cos(u)],[3*sin(u+1),182.4,-8+3*cos(u+1)],1.74,hair,fibre,[2*sin(u),.4,2*cos(u)],.8,9);
    }
    cut([[177,5.11,5.51,0,-8],[175.63,5.09,5.79,0,-8]],trim,metallic);
  }else if(tail) {
    round(0,177,-8,4.5,4.1,5.7,hair,fibre);
    round(0,177,-13,3.39,3.72,1.7,trim,metallic);
    if(sprint)joint=3;
    for(let i=0;i<13;i++){
      const u=i*tau/13;
      strand([sin(u)*2.1,177+cos(u)*2,-13],[sin(u)*4+3,145+3*cos(u*3),-24+3*cos(u)],
        2.45,hair,fibre,[4.1*sin(u),6.2,-4+cos(u)*2],.02,12);
    }
  } else if(curls){
    // Stagger the rows on the actual scalp. Both ends of each wave
    // taper back into the hair, leaving no open tube ends at the fringe.
    for(const [row,count] of [1,6,12,17,21].entries()){
      for(let i=0;i<count;i++){
        const phase=i*2.39+row*1.76, u=tau*i/count+row*.43;
        const t=row*(.259+.06*(1-cos(u)))+.053*sin(phase);
        const radial=sin(t), height=cos(t), sx=sin(u), sz=cos(u);
        const rise=2.02+.62*sin(phase)+.42*height;
        const sweep=2.38+.35*cos(phase);
        for(let lock=0;lock<2;lock++){
          // Keep each section across the bend of a curl. A fixed radial
          // section leaves pointed elbows at the roots of a tight wave.
          let previousV=-1, bend:Point, width:Point;
          surface((a,v)=>{
            const lift=sin(PI*v), wave=v*tau+phase;
            if(previousV!==v){
              const slope=PI*cos(PI*v);
              const path:Point=[sweep*2,(rise+.34*sin(wave))*slope+.34*tau*cos(wave)*lift,.83*tau*cos(wave)];
              bend=normal(path,[0,0,1]);
              width=normal(bend,path);
              previousV=v;
            }
            const r=(lock?.94:1.43)*(.04+.96*lift**.62);
            const along=(2*v-1)*sweep+r*(bend[0]*cos(a)+width[0]*sin(a));
            const outward=-1.15-2.02*(1-lift)**3+rise*lift+.34*sin(wave)*lift+r*(bend[1]*cos(a)+width[1]*sin(a));
            const across=lock*1.52-.64+sin(wave)*.83+r*(bend[2]*cos(a)+width[2]*sin(a));
            const spread=radial*outward+height*along;
            return [cranium*(sx*(9.63*radial+spread)+sz*across),
              168.5+height*(11.71+outward)-radial*along,
              -1.1+sz*(11.54*radial+spread)-sx*across];
          },hair,fibre,8,12);
        }
      }
    }
  } else if(short){
    // Close sporty crop. Sweep short sections diagonally over the
    // curved crown and sink the tips into the clipped temple fade.
    for(let layer=0;layer<5;layer++)for(let i=layer===4?-33:-14;i<=(layer===4?33:14);i++){
      const phase=i*2.39+layer*1.83;
      const fine=layer===4, fringe=layer>=3;
      const lane=i*(fine?.025:.082)+.021*cos(phase), outer=abs(lane)/1.16;

      const group=.047*cos(lane*6.8+.65)+.023*sin(lane*12);
      const end=fringe?1.057+(fine?.067+.032*sin(i*.8):.008)+.044*sin(phase)+group-.12*outer**3+.034*lane : -.49+layer*.534+.061*sin(phase);
      const sweep=(fine?.24+.09*cos(i*1.27):.65)*(1-.78*outer*outer)+.071*sin(phase*3);
      const length=(fine?.34:.95)+.075*cos(phase);
      let previousV=-1, fade=1, center:Point, lateral:Point, up:Point;
      surface((a,v)=>{
        const lift=sin(v*PI);
        if(previousV!==v){
          const x=lane+(v-1)*sweep+.035*lift*sin(phase+v*3.25);
          const t=end+(v-1)*length;
          up=[sin(x),cos(x)*cos(t),cos(x)*sin(t)];
          const turn=Math.atan2(up[0],up[2]), h=Math.acos(up[1]);
          const f=(h-.01)/hairline(turn);
          fade=Math.max(0,Math.min(1,(h-.86)*2.19));
          if(f>.87){
            const y=168.5+11.35*cos(h);
            const [,w,d,,z=-1.1]=headSection(y);
            const offset=.18+.38*Math.max(0,1-f)*4;
            center=[cranium*(w+offset)*sin(turn),y,z+(d+offset)*cos(turn)];
          }else center=scalp(turn,f);
          lateral=normal(up,[cos(x)*sweep,-sin(x)*sweep*cos(t)-length*up[2],length*up[1]-sin(x)*sin(t)*sweep]);
          previousV=v;
        }
        const width=(fine?.22+.057*cos(i*1.75):1.06+.074*sin(phase))*(.012+.988*lift**(fine?.83:.5));
        const across=width*sin(a);
        const height=(1-.82*outer**2)*(fine?.27:.49+.17*sin(phase)+.16*v);
        const out=-.08+height*lift+.209*width*cos(a)+(fringe?.055*v:0)+(fine?.12:0)-(fringe?.216:.51)*fade**2-.218*outer**4;
        const at=(j:number)=>center[j]+across*lateral[j]+out*up[j];
        return [at(0),at(1),at(2)];
      },hair,fibre,fine?4:6,fine?6:10);
    }
    // Fine tips overlap the clipped nape at staggered heights.
    for(const s of [-1,1])for(let j=0;j<48;j++){
      const phase=j*2.39, turn=1.18+j*.045+.025*sin(phase);
      let previousV=-1,p:Point;
      surface((a,v)=>{
        const t=s*(turn-.16*v);
        const h=.85+(.373+.072*cos(phase)+.128*(turn-1.18)/2)*v;
        if(previousV!==v){
          p=scalp(t,(h-.01)/hairline(t));
          previousV=v;
        }
        const width=(.419+.096*sin(phase))*sin(v*PI);
        const out=.26*sin(v*PI)-.161+.216*width*cos(a);
        return [p[0]+out*sin(t)+width*sin(a)*cos(t),p[1]+out*cos(h),p[2]+out*cos(t)-width*sin(a)*sin(t)];
      },hair,fibre,4,5);
    }
  } else if(!buzz) {
    // Broad, flattened locks overlap at the hairline and sweep backwards.
    // The tips share a direction rather than pointing out radially.
    const first=vertexCount, length=fittedHead?.88:.94;
    // The swept layers turn around the ear and continue down the nape.
    // Their wider faces follow the skull before the pointed ends lift free.
    for(const side of [-1,1])for(let row=0;row<8;row++){
      const count=row<4?8:row<6?6:4;
      for(let j=0;j<count;j++){
        const phase=j*2.39+row*4.17+side*.65;
        const start=.754+row*.046+Math.max(0,row-2)*.171;
        const lane=j/(count-1);
        const az=start+((fittedHead?2.85:2.95)-start)*lane+.043*cos(phase)-.08*side*lane;
        const fall=row*row*.019;
        const span=(.63+.29*cos(az)+.079*sin(phase))*(1+.29*lane**3);
        const root=.96+row*.145+.056*sin(phase);
        const flare=fittedHead?.17:.28+.12*sin(row*.41);
        const reach=(3.88+1.22*sin(phase*3)+1.71*sin(az))*(1-.73*fall)*(fittedHead?.77:1);
        surface((a,v)=>{
          const lift=sin(v*PI), turn=az+span*v*(fittedHead?1-.36*lane**3:1);
          const h=root-(.43-.066*row+.092*sin(phase)-.054*lane**2+(fittedHead?.081*lane:0))*v+.11*lift;
          const radius=(.012+(fittedHead?1.83:2.21)*lift**.7*(1-v*.47))*(1+.16*cos(phase));
          const roll=.38*cos(phase)+.46*v-.31*lane;
          const w=radius*sin(a),d=radius*.66*cos(a);
          const out=-.68+reach*(.93*v+.34*v*v)+cos(roll)*d-sin(roll)*w;
          const across=cos(roll)*w+sin(roll)*d;
          const spread=out*sin(h)+across*cos(h);
          return [side*cranium*sin(turn)*(9.55*sin(h)+spread*(1+flare*v*v)),
            168.5+(11.63+out)*cos(h)-across*sin(h),
            -1.04+cos(turn)*(11.32*sin(h)+spread)-(1.17-.87*fall)*v*v];
        },hair,fibre,6,8);
      }
    }
    // Taper each blade in two axes. Its curved spine twists from a broad
    // rooted section into a sharp swept tip.
    function blade(from:Point,to:Point,width:number,bow:Point,twist:number){
      // A section follows the sweep, including nearly vertical fringe
      // pieces. Fixed world-space sections used to expose the cut ends.
      const path=diff(to,from), across=normal(path,[0,1,0]), depth=normal(across,path);
      surface((a,v)=>{
        const lift=sin(PI*v), roll=twist*(v-.5);
        // Bury and taper the root, so a side view never exposes the
        // rectangular end of a lock at the temple or hairline.
        const w=width*(fittedHead?.87:1)*(1-v**1.42)*(.54+.52*lift)*Math.min(1,.03+v*5.2)+.012;
        const u=w*sin(a), d=w*cos(a)*(.38+.08*sin(3*a+2*roll));
        const side=u*cos(roll)-d*sin(roll), up=d*cos(roll)+u*sin(roll);
        function at(i:number){return from[i]+path[i]*v+bow[i]*lift+across[i]*side+depth[i]*up}
        return [at(0),at(1),at(2)];
      },hair,fibre,8,9);
    }
    for(let layer=0;layer<4;layer++){
      const count=10;
      for(let i=0;i<count;i++){
        const a=(i/(count-1)-.5)*2.19+.088*sin(layer*4+i);
        const sweep=layer/4;
        const x=(7.21-2.81*sweep*sweep)*sin(a)*cranium, y=172.2+3.1*cos(a)-layer*1.18;
        const z=4.26*cos(a)-layer*2.23;
        const rise=length*(6.18+1.6*cos(i*4.1+layer)+1.3*sin(3*a)-1.61*sweep);
        const side=length*(6.03*sin(a)-1.04+1.84*cos(4*i+layer))+1.57*sweep*sweep*sin(a);
        const trail=length*(11.4+2.2*cos(4.1*i+layer)-sweep*2.8);
        blade([x,y,z],[x+side,y+rise,z-trail],3.04,
          [side*.12,(1.19+.59*cos(3.2*i+layer))*length+1.03,1.3*cos(a)],1.47*sin(a));
      }
    }
    for(let i=0;i<14;i++){
      const a=i/6.5-1;
      const root:Point=[a*7.68*cranium,176.8-abs(a)*2,4.92-3.1*a*a];
      const tip:Point=[a*8.46*cranium+1.63,177.06+1.73*sin(i*3.47)+length*3.23,-5.27-length*3.68-a*a];
      blade(root,tip,2.65,[1.05,2.17,.37],1.13);
    }
    // Cover the central part of the fade under the lifted fringe.
    blade([1.37,172.44,7.27],[3.28,180.12,2.39],2.25,[-.52,.95,3.68],1.16);
    // Front locks frame the brow and lift into one asymmetrical crest.
    for(let i=0;i<13;i++){
      const a=i/6-1;
      const root:Point=[a*7.18*cranium,172.89-abs(a)*1.24,7.48-3.65*a*a];
      // Three offset peaks break up the silhouette of the long crest.
      const crest=i<4?-.77:i<10?.11:.83;
      const rise=(i<4?8.21:i<10?9.33:6.27)-abs(crest-a)*10;
      const tip:Point=[(8.14*a+4.01*crest)*cranium+length*(2.21+1.57*sin(i*3.47)),
        176.33-1.27*a*a+length*(rise+1.24*sin(i*2.7)),-2.04-2.89*a*a-1.52*cos(i*3.2)];
      blade(root,tip,2.64,[-.74,.11,2.17-.63*a*a],1.18);
      blade(root,[tip[0]-2.56,tip[1]-.68,tip[2]-3.27],1.86,[.53,.84,2.08],-1.12);
    }
    // Break the horizontal line of lifted roots with tapered tips.
    // Follow this skull's forehead so the points sit just above the skin.
    function fringe(x:number,y:number,offset:number):Point {
      const [,w,d,,z=-1.1]=headSection(y);
      return [x*cranium,y,z+d*Math.sqrt(Math.max(0,1-(x/w)**2))+offset];
    }
    for(let i=0;i<17;i++){
      const a=i/8-1,phase=2.39*i;
      const start=fringe(a*5.36+.74,176.96-.86*a*a,-.28);
      const end=fringe(a*7.48-.46+.33*sin(phase),173.27-2.26*a*a+.36*cos(phase)+.24*sin(3*a),fittedHead?-.185:.02);
      blade(start,end,(fittedHead?1.52:1.99)+.37*sin(phase),[.67*a-.43,.17,(fittedHead?.81:1.03)+.18*cos(phase)],.64*a+.21);
    }
    for(const s of [-1,1]){
      blade(fringe(.43*s,176.41,.03),fringe(s*6.19,172.07,.17),1.48,[.09*s,.39,1.47],-.34*s);
      blade(fringe(2.64*s,175.82,.03),fringe(s*7.28,170.74,.14),1.59,[.39*s,.52,1.52],-.14*s);
    }
    for(const s of [-1,1]){
      blade([2.53*s*cranium,173.03,6.74],[8.49*s*cranium,178.64,3.59],1.96,[1.92*s,.85,1.42],.68*s);
      blade([3.54*s*cranium,173.21,6.89],[9.73*s*cranium,177.04,.13],1.99,[1.88*s,.34,.95],.79*s);
      blade([3.53*s*cranium,173.79,6.98],[9.29*s*cranium,177.97,2.46],1.91,[2.04*s,.19,.49],.63*s);
      blade([4.48*s*cranium,173.42,6.47],[9.71*s*cranium,175.63,1.43],1.34,[1.39*s,.39,.86],1.18*s);
      blade([4.06*s*cranium,173.73,6.98],[10.37*s*cranium,179.98,-2.73],2.13,[1.33*s,.56,.64],.74*s);
      blade([4.23*s*cranium,173.59,6.73],[10.17*s*cranium,177.89,.43],1.74,[1.94*s,.89,.17],1.25*s);
      blade([5.41*s*cranium,173.67,6.06],[11.18*s*cranium,175.94,-2.52],1.46,[1.91*s,.43,.93],.96);
      blade([5.67*s*cranium,173.84,5.15],[10.71*s*cranium,173.44,-4.94],1.19,[1.24*s,.31,.39],1.07);
    }
    if(fittedHead&&(!sample||gallery)){
      // Stagger the fine fringe across the roots of the lifted locks.
      for(let i=0;i<36;i++){
        const a=i/17.5-1, phase=2.39*i;
        const root=fringe(a*6.1,175.73-.94*a*a,-.16);
        const end=fringe(a*7.96-.21+.35*sin(phase),173.71-2.71*a*a+.29*cos(phase)+.31*sin(3*a),.19);
        const bend:Point=[1.28*a-.86,.21,.98+.15*cos(phase)];
        strand(root,end,.164+.059*sin(3*phase),hair,fibre,bend,.008,5);
      }
    }
    // Catch warm light on the curved surfaces, keeping shaded roots
    // and the selected dye in the same palette as the other cuts.
    for(let k=first*stride;k<vertexCount*stride;k+=stride){
      const v=vertices[k+10], ridge=.5+.5*cos(tau*vertices[k+9]);
      vertices[k+7]=(.58+.42*ridge)*(.46+.54*sin(v*2.16));
    }
  }
  joint=2;
  if(fittedHead)pose=([x,y,z])=>{
    if(kit.accessory===3)return hinge([x*breadthAtTemple*(femme?.893:.908),y-.48,z-.41]);
    const temple=kit.accessory===5||shield?unit((5-z)/7):0;
    return hinge([x*accessoryWidth*(femme?.94:.937)*(1-.129*temple),y*.96+8.12+.082*(7-z)-.48*temple,
      z*.947+(femme?-.1:.13)+.55*Math.exp(-((x/4)**2))]);
  };
  const eyewearStart=indexCount;
  if(kit.accessory===5){
    for(const s of [-1,1]){
      const lens=(a:number,v:number):Point=>{
        const u=(a/PI+1)*.55+.079;
        return [s*10.24*cranium*sin(u),169.01-1.11*sin(u*2.7)-v*(3.52+1.5*sin(2.64*u)),cos(u)*11.3+1.02-v*.21];
      };
      surface(lens,trim,visor,23,6);
      surface((u,v)=>offset(lens(u,v*.25),[0,.25,.24]),trim,metallic,23,3);
      strand([s*9.35*cranium,166.85,5.5],[s*9.53*cranium,166,-3],.65,ink,metallic,[s*.3,.1,0]);
    }
    strand([-1.61,167.16,12.16],[1.61,167.16,12.16],.52,ink,0,[0,.36,0]);
  }else if(shield){
    // Keep the original wrap, and match the gallery's swept Sprint brow
    // and deeper Alpine lens in the modular head's centimetre coordinates.
    const race=kit.accessory===6, alpine=kit.accessory===7;
    const span=race?1.22:alpine?1.35:1.28;
    // The fitted eyes sit lower and farther back than the painted fallback.
    const inset=fittedHead?(femme?1.15:.8)+(alpine?.29:0):0;
    const level=fittedHead?166.31:167.18;
    const wrap=(a:number,v:number,k:number):Point=>{
      if(race||alpine){
        // Round the corners without folding the last columns back on
        // themselves. The lower bead extends slightly past the lens.
        const angle=a*(1-(race?.18:.13)*(a/span)**4*(1-2*unit(v))**4);
        const r=abs(sin(angle));
        const high=race?1.7+1.2*r*r-.5*r**6:2.5-.3*r*r;
        const low=race?-2.3+2.1*Math.exp(-25*r*r)+2.6*r**4:
          -3.2+2.3*Math.exp(-24*r*r)+1.1*r**3;
        return [((race?9.55:9.93)*cranium+k)*sin(angle),level+high+(low-high)*v,
          ((race?11.61:12.09)-inset+k)*cos(angle)+.94-.36*(1-v)+.2*sin(PI*v)];
      }
      const drop=4.37+1.54*cos(a*2.18)-1.57*Math.exp(-a*a*37);
      return [(9.62*cranium+k)*sin(a),169.84-.38*abs(a)**2-v*drop-.19*cos(a*3.48), (11.61+k)*cos(a)+.94-v*v*.51];
    };
    const brow=race?.105:alpine?.155:.126;
    surface((a,v)=>wrap(a,v,.03),lensTint,visor,40,8,span);
    surface((a,v)=>wrap(a,v*brow,.22),race?ice:ink,metallic,40,2,span);
    surface((a,v)=>wrap(a,race?.967+v*.06:alpine?.898+v*.13:.941+v*.1,.14),ink,metallic,40,2,span);
    surface((a,v)=>wrap(a,(race?.089:alpine?.131:.103)+v*.034,.29),trim,metallic,40,1,span);
    for(const s of [-1,1]){
      const hinge=wrap(s*(race?1.18:alpine?1.29:1.22),.39,0);
      const gauge=race?.58:alpine?1.18:.83;
      round(...hinge,.75,race?.62:alpine?1.13:.73,.76,ink,metallic,9,7);
      strand(hinge,[s*9.37*cranium,166.74,-3.3],gauge,ink,metallic,[s*.65,.29,0],.37);
      strand(offset(hinge,[s*(race?.34:alpine?.79:.46),.09,0]),[s*9.92*cranium,166.94,-2.16],
        race?.31:alpine?.51:.38,trim,metallic,[s*.68,.26,0],.12);
    }
  }else if(kit.accessory===2){
    cut([[171.6,9.4*cranium,11.3,0,-.8],[171,9.65*cranium,11.5,0,-.8],[168.9,9.72*cranium,11.42,0,-.8]],trim,0,30,4);
  }else if(kit.accessory===3){
    for(const s of [-1,1]){
      strand([s*9.6,165,-.3],[fittedHead?0:s*1.7,fittedHead?180.5:181.6,-2.2],.9,ink,0,[s*2.2,3.5,0]);
      round(s*9.8,164.3,-.3,2.3,3.9,3.7,ink);
      round(s*11.23,164.3,-.3,1.1,3.26,3.11,trim,metallic);
      round(s*11.68,164.3,-.3,.88,2.72,2.65,rubber);
    }
  }
  if(!sample&&(shield||kit.accessory===5)){
    // The face camera skips just this index prefix. The shoe remains
    // the final contiguous range and the full look still takes one draw.
    opticsCount=indexCount-eyewearStart;
  }
  if(sprint)return pack();
  joint=1;
  pose=([x,y,z])=>{
    const waist=Math.exp(-((y-112)**2)/133);
    const hip=Math.min(1,Math.max(0,(109-y)/12));
    const torso=breadth*(1-hip)+fit*hip;
    if(femme) {
      // Continuous bust, rib cage, waist and pelvis on one tailored torso.
      x*=1-.09*waist;
      z*=1-.16*waist-.095;
      z+=2.11*Math.exp(-((y-131)**2)/61)*Math.max(0,z*.091);
    }
    const shoulder=Math.exp(-((y-142)**2)/84);
    // Carry the width through the upper back and tuck the waist back
    // into the original belt. Keep the hood and collar on the neck.
    const lats=Math.exp(-((y-134)**2)/134);
    x*=1+.044*shoulder;
    if(panel==='top')x*=1+(femme?.037:.092)*lats-(femme?.03:.055)*waist;
    return [x*torso+(149-y)*.057-1.28,y-.071*x+.82*shoulder,z];
  };
  // Paired sternocleidomastoids run from below the ear towards the
  // sternum. Keep the centre soft, especially beneath the jaw. Fade the
  // relief inside the collar, where the base still fits every neckline.
  cut([[163,6.22,6.53],[159,5.66,6.17],[157,5.28,5.81],[155,4.95,5.56],[153.5,4.96,5.51],
    [152,5.51,5.98],[150,7.11,7.12],[146,11,8.1],[139,17,8.92]],
    skin,dermis,36,22,([x,y,z],a)=>{
      if(y<=148)return [x,y,z];
      const h=(y-148)/15;
      const path=.16+1.26*h;
      const band=Math.exp(-((abs(a)-path)**2)/.085);
      const dip=Math.exp(-a*a*11)*Math.exp(-((y-150.8)**2)/6);
      const relief=(femme?.52:.66)*band*sin(PI*h)-.46*dip;
      const front=Math.max(0,cos(a));
      const join=Math.min(1,Math.max(0,(y-152.74)/3.9));
      const rise=join*join*(3-2*join)*Math.min(1,(163-y)/5);
      const follow=greet?Math.max(0,(y-151)/12):0;
      const shoulder=Math.exp(-((y-153.45)**2)/8);
      const nape=(1+join*(cranium/size-1)*.84)*(1-.32*follow*follow)
        *(1+(femme?.092:.109)*shoulder);
      if(fittedHead){
        const snug=unit((y-156)/6);
        const pull=snug*snug*(3-2*snug);
        return [x*nape*(1-.39*pull-(femme?.146:.105)*shoulder)+.78*follow+.24*rise+sin(a)*relief,y+(greet?1.29*join:0),
          z*(1-.32*pull)+1.63*follow+cos(a)*relief+rise*(.23+front*2.07)];
      }
      return [x*nape+2.71*follow+sin(a)*relief+1.46*rise*front,y+(greet?1.29*join:0),z+2.12*follow+cos(a)*relief+rise*front**2*(femme?4.2:3.38)];
    });
  if(sample==='face')return pack();
  panel='top';
  const shirt:Ring[]=[[150,7.1,7.3],[147,14,9],[145,19.5,10.6],[141,21.5,11.6],[135,21.6,12.7,0,.75],
    [130,20.56,12.57,0,.48],[125,19.23,11.35],[119,17.41,10.35],[115,16.42,10.42],
    [108,16.79,10.67],[102,17.56,11.37,0,-.15],[99,18.05,11.6,0,-.25],[96,17.43,11.22,0,-.35],[95,16.7,11,0,-.45]];
  // The two street hoodies follow the coaches' distinct patterns.
  // Crop the ribbed one above the waist, keeping UVs on the garment.
  const croppedHoodie=hoodie&&femme;
  const shirtPattern=pattern(shirt);
  surface((a,v)=>{
    const [x,py,pz]=shirtPattern(a,v*(croppedHoodie?.61:1));
    let y=py,z=pz;
    const side=abs(sin(a));
    const front=Math.max(0,cos(a));
    if(kit.top===0||hoodie||shell)y-=Math.max(0,1-v*4)**2*front**4*3.47;
    const dart=Math.exp(-((y-114)**2)/92)*side;
    const fold=pow(v,2)*(.67*cos(35*v+a*5)+.72*sin(45*v-3*a)+.41*sin(a*13))
      +dart*(1.1*cos(31*v-7*a)+.54*cos(53*v+3*a))+.24*sin(19*a)*sin(v*PI);
    const r=(fitted?-.31:varsity?1.68:hoodie||shell||jacket?1.32:crew?1.11:team?.51:0)+fold*(fitted?.24:1);
    if(kit.top===8) y-=Math.max(0,1-v*4)**2*(Math.max(0,cos(a))**4)*5.13;
    if(v>.11&&v<.37)z+=1.09*sin((v-.11)*12.08)*cos(3*a);
    z+=.55*Math.exp(-((y-140)**2)/7)*cos(6*a);
    if(!femme){
      const pec=Math.exp(-((y-134)**2)/34-((abs(x)-9)**2)/68);
      z+=1.46*pec*front;
    }
    // Diagonal pull lines run from the pocket towards the side seams.
    // Ease narrows at the cuff, where the loose folds turn back inside.
    if(hoodie){
      const edge=Math.max(0,Math.min(1,(1-v)*14));
      const roll=sin(PI*edge);
      const pull=y+3.8*cos(a*2+.6)+1.96*sin(a*3)-1.1*sin(a);
      const diagonal=.85*sin(.89*pull)+.39*sin(.48*pull+2*sin(a))+.21*sin(10*a);
      const stress=side*Math.exp(-((y-111)**2)/199);
      const gather=.74*side+.67*front+.23;
      const relief=diagonal*(.62*stress+gather*v**2)+.49*fold;
      const ease=(femme?.24:.97)*v*v+.21*side;
      const shape=1.41+edge*(relief+ease)+roll*.62-(1-edge)*1.71;
      const hang=v**3*(.63*sin(2*a-.18)-.33*front+.38*cos(3*a));
      return [x+shape*sin(a),y+hang,z+shape*cos(a)];
    }
    return [x+r*sin(a),y,z+r*cos(a)];
  },white,chest,54,croppedHoodie?32:51);
  if(croppedHoodie){
    cut([[119,14.9,8.4],[118,19.58,12.71],[116,19.06,12.08],[114,17.98,11.33],[113.8,14,8]],ink,0,32,8);
    cut([[115,18.72,11.93],[114.49,18.44,11.78]],trim,0,32,1);
    // Obliques converge towards the hip. Keep the navel and central
    // line shallow so they read in moving light, for every skin tone.
    cut([[116,15.9,10.32],[114,15.7,10.28],[109,15.12,10.04],[104,15.84,10.38],
      [99,15.7,10.26],[96,14.3,9.42],[94,13,8.6]],skin,dermis,48,25,([x,y,z],a)=>{
        const front=Math.max(0,cos(a));
        const pocket=Math.exp(-((y-102.3)**2)/.99-x*x*.88);
        const flank=Math.exp(-((abs(x)-8-.34*(y-106))**2)/3.1);
        const centre=Math.exp(-x*x*.56);
        const absWall=Math.exp(-((abs(x)-3.5)**2)/9);
        const relief=.46*sin((y-95)*.14)-.61*flank-.29*centre-.58*pocket
          +absWall*(.48+.13*cos((y-104)*1.15));
        return [x,y,z+front*relief];
      });
  }
  const rim=varsity||hoodie||shell||crew||jacket&&!fitted?1.74:.6;
  if(hoodie){
    // Anchor the knit to the pelvis. The facing rolls in at both edges.
    // The centre front dips under the drawcord, the sides ride on the hip.
    const chestPose=pose;
    joint=0;
    pose=([x,y,z])=>[x*fit+1.5,y,z];
    const band:Shape=([x,y,z],a,v)=>{
      const side=sin(a),front=cos(a);
      const dip=1.07*side*side-.83*front-.54*side+.24*sin(3*a);
      const rib=(.089*cos(13*a)+.115*cos(PI*v*6))*sin(v*PI);
      return [x+side*rib,y+dip*(1-.44*v),z+front*rib];
    };
    const rise=croppedHoodie?1.29:0;
    cut([[98.88+rise,13.92,8.2],[98.24+rise,16.14,10.13,0,-.35],
      [97.87+rise,16.42,10.74,0,-.64],[97.24+rise,16.43,10.77,0,-.76],
      [95.5,17.27,11.52,0,-.82],[93.95,17.81,11.74,0,-.86],
      [93.61,17.71,11.66,0,-.84],[93.22,16.72,10.6,0,-.79]],ink,0,36,11,band);
    for(const s of [-1,1]){
      const eyelet:Point=[s*1.18,95.24+rise,10.58-.3*rise];
      const end:Point=[s*1.63,86+rise+s*.69,12.77];
      round(...eyelet,.78,.78,.52,silver,metallic,7,4);
      strand(eyelet,end,.43,'#f7f0e8',0,[s*.19,.16,1.27],.38,7);
      strand(end,[end[0]-.08*s,end[1]-2,end[2]+.04],.45,silver,metallic,[0,0,0],.34,2);
    }
    joint=1;
    pose=chestPose;
  }else{
    cut([[97,14+rim,8+rim],[96,17.9+rim,11.4+rim,0,-.36],[95,18+rim,11.5+rim],[92.8,17.7+rim,11.31+rim]],ink,0,32,8);
    cut([[94.3,18.08+rim,11.66+rim],[93.7,18+rim,11.62+rim]],trim,0,32,2);
  }
  if(hoodie){
    // The hood rolls out at the sides of the neck, falls into a second
    // fold on the shoulders, then hangs loose between the shoulder blades.
    // Each contour gives side radius and height, centre front height/depth,
    // centre back height/depth. Inside and outside share the rolled edge.
    const folds=[
      [4.12,151,148.4,4.46,151,-5.1],[6.15,152.12,149.66,6.65,152.2,-6.89],
      [7.12,152.29,149.71,7.52,152.5,-7.55],[9.68,152.37,147,10.69,152.96,-11.65],
      [11.8,154,144.6,12.5,156,-14],[13.6,155,144,13.1,157,-16],
      [14.9,155.3,143.6,13.5,157.2,-18],[16.2,155,143,13.8,156.7,-20],
      [17,154,142.4,13.9,155.8,-21],[17.4,153,141.7,13.8,154.6,-21.6],
      [17.3,152,141.1,13.6,153.5,-21.4],[16.9,151.6,140.7,13.3,152.9,-20.5],
      [16.5,151.4,140.6,13.2,152.5,-20.3],[17.6,151.3,140.4,13.4,152,-21.3],
      [18.9,150.7,140,13.5,151.2,-22.9],[19.8,149.7,139.6,13.6,149,-24.6],
      [20.2,148.2,139,13.4,147,-25.2],[19.8,146.8,138.5,13.2,145.2,-25],
      [19.1,145.7,137.9,13,143,-23.3],[17,144.3,137,12.7,140,-21.6],
      [15.5,143,136.6,12,136,-20.1],[14.6,142,136,11,132,-18.5],
      [12.2,141,135,9,129,-17.1],[10,139,134,8,127,-15.4],
      [9,138,133,7,126,-12.5],[8,137,132,6,128,-8],
    ];
    const hood=(a:number,i:number):Point=>{
      const [w,y,front,z,back,depth]=folds[i];
      const c=cos(a), f=Math.max(0,c), b=Math.max(0,-c);
      const loose=Math.min(1,i/6);
      const rumple=sin(4*a+.2*i)*.43+.23*sin(7*a-.18*i);
      const side=-Math.min(i*.51,3.1);
      const notch=Math.exp(-((a+.04)**2)/.068);
      const edge=Math.exp(-((i-7)**2)/12);
      const seam=.42*Math.exp(-((PI-abs(a))**2)/.008);
      const returnFold=1.14*sin(4*a+.42*i)*Math.exp(-((i-16)**2)/26)*b;
      const tuck=Math.min(1,Math.max(0,(i-10)/5));
      const drape=.98*f**5*Math.exp(-((i-5)**2)/4);
      const frontZ=z+(.51-4.1*tuck)*loose+drape;
      // The two rolls pull down at the drawcord and open towards the jaw.
      const hollow=(1.7*notch+.67*f)*edge;
      const neck=Math.exp(-((i-1.67)**2)/1.7);
      const crown=Math.exp(-((i-9)**2)/4)*sin(a)**2;
      const backZ=depth+loose*(rumple+2.01+returnFold+seam);
      const lift=.73*Math.exp(-((i-8)**2)/5)*sin(2*a)**2;
      return [sin(a)*(w-.81*edge+loose*rumple+returnFold+.91*crown),
        y+lift+1.51*crown-hollow+neck*(.49*f+.46*sin(a)**2)-.18*notch*Math.max(0,1-i/5)+(front-y)*f**1.74+(back-y)*b**2+loose*(rumple+.84*sin(2*a))-.7*b*edge-.62*edge+.44*sin(3*a)*edge,
        side+(frontZ-side)*f+(backZ-side)*b+.85*edge*f];
    };
    // Join the rolled lining, narrow piping and return edge at
    // identical points. Each side has its own fabric normal.
    const piping=(a:number):Point=>{
      const [x,y,z]=hood(a,2);
      return [x+.198*sin(a),y-.115,z+.198*cos(a)];
    };
    surface((a,v)=>hood(a,Math.round(v*2)),ink,0,56,2);
    surface((a,v)=>v?piping(a):hood(a,2),trim,0,56,1);
    surface((a,v)=>v?hood(a,2+Math.round(v*3)):piping(a),ink,0,56,3);
    surface((a,v)=>hood(a,5+Math.round(v*(folds.length-6))),base,0,56,folds.length-6);
    for(const s of [-1,1]){
      const eyelet=hood(s*PI/8,8);
      round(...eyelet,.89,.89,.59,silver,metallic,8,5);
      round(eyelet[0],eyelet[1],eyelet[2]+.33,.63,.63,.38,ink,0,8,5);
      const end:Point=[s*5.71,(femme?128.9:125.1)-s*.33,15.08];
      strand(eyelet,end,.48,'#f7f0e8',0,[s*.53,0,2.17],.45,16);
      const tip:Point=[end[0],end[1]-2.58,end[2]-.12];
      strand(end,tip,.54,'#b4aba3',metallic,[0,0,0],.5,3);
    }
  }else if(kit.top===0||shell){
    // A fitted rib-knit neck bridges the skin and the deep hood.
    cut([[151.2,6.51,7.44],[149.5,8.48,8.26],[146,11.31,9.43],[142,12.31,11.37]],ink,0,38,10,
      ([x,y,z],a)=>[x,y-.88*Math.max(0,cos(a)),z]);
    cut([[150.9,6.9,7.6],[150.35,7.76,8.09]],trim,0,35,3,
      ([x,y,z],a)=>[x,y-.88*Math.max(0,cos(a)),z]);
    // A folded inner lining closes the gap between the hood and neck.
    cut([[152,7.76,7.73,0,-.7],[151,9.04,8,0,-.97],[148.31,10.12,9.56,0,-.4]],base,0,29,6,
      ([x,y,z],a)=>[x,y-2.09*Math.max(cos(a),0)**3,z]);
    cut([[154.2,8.19,7.68,0,-1.25],[152,10.21,9.07,0,-1.35],[149,13.43,10.31,0,-1.3],[144,13.16,11.92,0,-1.1]],ink,0,30,9,([x,y,z],a)=>[x,y-8.3*Math.max(cos(a),0)**3,z]);
    cut([[154,11.4,10.4,0,-3.2],[151,16.1,14.4,0,-4.9],[148,18.9,15.2,0,-5.7],[145,19.4,12.6,0,-5.8],[136,13.3,9.3,0,-7.41],[133,7.5,6.1,0,-8]],
      shell?base:trim,0,32,16,([x,y,z],a)=>[x,y+1.25*sin(5*a)-13.2*pow(Math.max(cos(a),0),3),z]);
    for(const s of [-1,1]){
      strand([s*13,149,2],[s*4.1,140,11.3],3.05,base,0,[s*1.8,1.2,2],1.21);
      strand([s*12,150.6,1.58],[s*3.46,140.6,11.41],1.01,ink,0,[s*1.8,1.69,2.26],.71);
      strand([s*14.23,150.88,2],[s*6,140.8,12.3],.79,trim,0,[s*1.6,1.63,2],.33);
      const eyelet:Point=[s*7.4,143.5,12.94];
      const cord:Point=[s*8.13,126-s*2,16.87];
      round(...eyelet,.92,.89,.53,silver,metallic);
      round(eyelet[0],eyelet[1],eyelet[2]+.32,.56,.58,.31,ink);
      strand([s*11.83,151.6,4.13],[s*7.7,144.01,12.07],.43,ice,0,[s*.76,1.18,1.48],.17);
      strand(eyelet,cord,.32,ice,0,[s*1.11,0,2.26],.29,12);
      strand(cord,[s*8.24,123-s*2,16.12],.44,trim,metallic);
    }
  }else if(kit.top===8){
    cut([[150.5,7.53,7.66],[149,10.43,8.52],[148.31,11.88,8.95]],trim,0,36,5,
      ([x,y,z],a)=>[x,y-5.31*Math.max(0,cos(a))**4,z]);
  }else if(varsity||fitted){
    cut([[152.4,7.16,7.41],[150,8.41,8.4],[148.1,12.21,9.12]],ink);
    cut([[152,7.84,7.83],[151.3,8.17,8.13]],trim);
    if(varsity)for(let i=0;i<7;i++){
      const y=142-7*i;
      round(.65,y,shirt.find(r=>r[0]<=y)[2]+1.72,.72,.72,.88,silver,metallic);
    }
  }else{
    cut([[150.3,7.4,7.6],[149,10.28,8.31],[148.4,11.69,8.83]],trim);
  }
  panel='legs';
  // Pelvis and underlayer. Width changes share the same landmarks.
  joint=0;
  pose=([x,y,z])=>[x*fit+1.5,y,z];
  // Narrow inside facing below the belt. The two leg panels blend into
  // a single waist above it, including on the low-poly shelf samples.
  if(jog)cut([[97,12,8.2,0,-1.25],[90,13,9.1,0,-1.4],[83,12,9.31,0,-1.32],
    [78,8,7.44,0,-1.14],[74,.8,1.3]],base);
  else cut([[97,12,8,0,-.82],[90,12,9.1,0,-1],[85,12,9.2,0,-1.12],[80,7,7.31,0,-1.17],[78,1,1]],
    kit.legs===0||split||basket?base:ink);
  const sleeveDrop=crew?9:hoodie?(femme?(greet?11:6):greet?-2:-5):0;
  const sleeveEdge=127-sleeveDrop;
  const ridge=(x:number,w:number)=>Math.exp(-x*x/w);
  for(const s of [-1,1]){
    panel='top';
    joint=3;
    const rest=relaxedArm(kit,s);
    const wave=s<0&&greet;
    pose=([x,y,z])=>{
      if(wave){
        // Follow the centreline of the upper arm into the forearm. The
        // integral of the bend keeps the sleeve and elbow continuous.
        const reach=143-y;
        const hinge=Math.max(0,Math.min(1,(reach-20)/16));
        const forearm=8*hinge*hinge+Math.max(0,reach-36);
        const upper=reach-forearm;
        const hand=Math.max(0,Math.min(1,(reach-49)/7));
        const out=Math.max(0,reach-52);
        const cx=-21.5*breadth-1.06-upper*.287-forearm*.039+out*.265;
        const cy=143.7-upper*1.053+forearm*.092-out*.094;
        const cz=2+upper*.369+forearm*.986-out*.119;
        // Supinate gradually after the elbow. Local X rises to the palm
        // normal. The radial side of the wrist carries the thumb.
        const roll=.19+Math.max(0,Math.min(1,(reach-25)/24))*1.03+hand*.114;
        const azimuth=-.603+.564*hinge+.304*hand;
        const elevation=-1.159+1.273*hinge-.178*hand;
        const palm=1+.175*Math.max(0,Math.min(1,(reach-43)/9));
        const u=(x*shoulder*cos(roll)-z*sin(roll))*palm;
        const v=(x*shoulder*sin(roll)+z*cos(roll))*palm;
        return [cx+u*cos(azimuth)-v*sin(elevation)*sin(azimuth),
          cy+v*cos(elevation),
          cz-u*sin(azimuth)-v*sin(elevation)*cos(azimuth)];
      }
      if(s>0&&hoodie){
        // The elbow opens outward while the palm rests on the hip.
        // Tilt the rings with the arm through the bend and swivel the
        // glove around the wrist to follow the side of the waistband.
        const h=143-y;
        const hinge=Math.max(0,Math.min(1,(h-22)/12));
        const down=Math.max(h-34,0)+6*hinge*hinge;
        const upper=h-down;
        const grip=Math.max(0,Math.min(1,(h-48)/7));
        const sx=breadth*20.34-1.48;
        const ex=greet?43:37;
        const wx=(femme?22.6:24)*fit;
        const swing=((ex-sx)/28)*(1-hinge)+(wx-ex)/24*hinge;
        const sleeve=Math.min(1,Math.max(.64,(h+5)/11));
        const tilt=Math.atan2(swing,.8)*sleeve+grip*(greet?-.17:.28);
        const turn=grip*(greet?1.04:.73)+hinge*.12;
        const u=x*shoulder*cos(turn)-z*sin(turn);
        const v=x*shoulder*sin(turn)+z*cos(turn);
        const lean=hinge*.76-.32;
        return [sx+(ex-sx)*upper/28+(wx-ex)*down/24-grip*Math.max(0,h-56)*.26+u*cos(tilt)-v*sin(lean)*sin(tilt),
          142.9-upper*(greet?.71:.755)-down*(greet?.802:.73)+grip*Math.max(0,h-56)*.258+u*sin(tilt)+v*sin(lean)*cos(tilt),
          .3-upper*(greet?.15:.27)+down*(greet?.44:.50)+v*cos(lean)-grip*(femme?1.78:.83)];
      }
      return rest(x,y,z);
    };
    // Capture the actual pose before the glove and shoe override it.
    // The hoodie braces one elbow and cannot use the relaxed centreline.
    const armStart=vertexCount,armPose=pose;
    if(!jacket){
      const light:number[]=[];
      const start=vertexCount*stride;
      const exposed=fittedHead&&(kit.top===1||kit.top===8);
      cut([[145.4,.11,.11],[144.3,4,4.2],[141,5.75,6.42],[137,6.61,7.23],[134,6.03,7],
        [131,5.04,5.93],[126,5.42,6.66],[121,4.98,5.4],[117,3.68,4.24],[114,4.01,4.35],
        [109,4.28,4.74],[104,4.02,4.31],[94,2.66,3.21],[91,2.63,3.09]],skin,dermis,24,exposed?44:greet?38:28,([x,y,z],a)=>{
          if(exposed&&y>134){
            // Sample the exposed deltoid by angle so the crown rolls
            // into the upper arm without a flat bevel at the shoulder.
            const theta=(145.4-y)*Math.PI/(2*11.4);
            const radius=Math.max(.016,Math.sin(theta)),rise=Math.cos(theta);
            y=134+11.4*rise;
            x=Math.sin(a)*radius*(6.03+1.66*rise)-s*rise**3*1.46;
            z=Math.cos(a)*radius*(7+1.16*rise);
          }
          const front=cos(a),side=sin(a)*s;
          const outer=Math.max(0,side),inner=Math.max(0,front);
          const visible=team?Math.max(0,Math.min(1,(sleeveEdge+5-y)/6)):1;
          const strength=(femme?.99:1.15)*(.8+.2*visible);
          if(!visible){
            light.push(0,0);
            return [x*strength,y,z*strength];
          }
          // Offset the back of the elbow from the inner crease. The
          // brachioradialis crosses the forearm towards the thumb.
          const flex=ridge(y-124+side*2,43)*ridge(side-.51-.063*(y-124),.083)*inner;
          const biceps=ridge(y-125.6,24)*inner**1.5;
          const triceps=ridge(y-128,38)*Math.max(0,-front+.25*side);
          const upper=.84*ridge(y-123+front*3,13)*outer-.71*flex;
          const point=.76*ridge(y-115.3,5.1)*Math.max(0,-front);
          const crease=ridge(y-117+side*1.87,3.8)*(.52+.57*front);
          const radial=front-.68-.048*(y-104);
          const channel=ridge(y-105,51)*ridge(radial,.054)*outer;
          const tendon=ridge(y-105,81)*ridge(radial+.31,.064)*outer;
          const longus=ridge(y-109-side*3,52)*Math.max(0,.88*front+.81*side)**3;
          const flexor=ridge(y-108+side*3,45)*Math.max(0,.69*front-.84*side)**3;
          const forearm=.68*longus+.55*flexor+.84*tendon-.63*channel;
          const mass=(femme?.71:1.07)*(hoodie?1:.65);
          const swell=(femme?.64:1.12)*(biceps+triceps+.68*ridge(y-109,51)*Math.max(0,side+.18*front));
          const r=visible*(swell+mass*(upper+point-crease+forearm));
          // Bake contact before the arm rotates. These terms follow the
          // mesh through the idle animation and any palette change.
          const wrist=.48*ridge(y-(greet?98:96),6.5);
          const contact=(exposed?.22:.42)*ridge(y-118+side*1.8,3.6)*Math.max(0,front+.68*side);
          const cuff=team?.38*ridge(y-sleeveEdge,5.7):0;
          light.push(Math.min(.6,contact+wrist+.61*channel+.21*flex+cuff),
            .35*ridge(y-124,27)*ridge(side-.22-.058*(y-124),.15)*inner+.43*tendon);
          if(!fittedHead)return [x*strength+r*sin(a),y,z*strength+r*front];
          // Shape the arm in its own frame so flexing cannot inflate the
          // forearm. Carry the elbow into the triceps and wrist taper.
          const elbow=ridge(y-117,36),bicep=ridge(y-125,79),lower=ridge(y-105,69);
          const bent=hoodie&&(s>0||greet);
          const peak=wave&&!femme?.17*ridge(y-123,40):0;
          const taper=exposed&&s>0?1-.079*ridge(y-121,8)+.05*ridge(y-117,5):1;
          const width=femme?1+.32*elbow+.10*lower:
            1+.17*elbow-.11*bicep-.17*lower-(bent?.075:0)+peak;
          const depth=femme?1+.15*elbow-.12*bicep:
            1+.13*elbow-.24*bicep-.16*lower-(bent?.065:0)+peak;
          return [(x*strength+r*sin(a))*width*taper,y,(z*strength+r*front)*depth*taper];
        });
      for(let j=0,k=start;j<light.length;j+=2,k+=stride){
        vertices[k+7]=light[j];
        vertices[k+8]=light[j+1];
      }
      if(team){
        const drop=sleeveDrop;
        const closeCuff=fittedHead&&hoodie;
        const sleeveFit=closeCuff?(femme?.93:.91):1;
        const allowance=(femme?(greet?-1.48:0):.74)+(drop?1.22:.24);
        cut([[147,.35,.32,-2.6*s],[146,4.71,5.22,-2*s],[143,6.43,7.68,-s],[138,7.44,8.17],[131,7.28,7.41],[127,6.8,7.59]],white,sleeve,22,16,([x,y,z],a,v)=>{
          const drape=(hoodie||crew)?v*(.8+.41*sin(9*a)+(femme&&greet?.61*sin(30*v+2*a):0)):0;
          const room=femme?1-(greet?.185*v*v:0):1.1;
          return [(x*room+drape*sin(a))*sleeveFit,y-drop*v,(z*room+drape*cos(a))*sleeveFit];
        });
        cut([[128-drop,6.89,7.63],[127-drop,6.98,7.65],[126.1-drop,6.76,7.61]],hoodie&&!femme?white:trim,0,24,4,([x,y,z],a)=>{
          return [(x+sin(a)*allowance)*sleeveFit,y,(z+cos(a)*allowance)*sleeveFit];
        });
        // Turn the knit inward around the exposed elbow. The facing
        // meets the last cuff ring and ends inside the arm.
        if(closeCuff)cut([[127-drop,2.4,2.4],
          [126.1-drop,(6.76+allowance)*sleeveFit,(7.61+allowance)*sleeveFit]],ink,0,24,1);
      }
    }else{
      cut([[146.7,.17,.22,-s*3.1],[145.3,4.98,5.68,-s*1.72],[141,7.32,8.33],[136,8.09,8.62],
        [132,7.3,7.84],[127,6.43,7.64],[120,6.5,6.66],[116,6.12,6.64],[113,7.43,7.2],
        [108,6.13,6.54],[103,5.44,5.82],[98,5.56,5.71],[95.4,4.79,4.95],[94.4,3.2,3.68]],
        white,sleeve,26,32,([x,y,z],a,v)=>{
          const elbow=Math.exp(-((v-.63)**2)/.027);
          const r=v*(.52*sin(49*v+3*a+sin(7*a))+.39*cos(47*v-2*a))
            +elbow*.54*cos(57*v+1.8*a)*cos(a);
          const seam=fitted?.84:varsity?1.08:1;
          return [x*seam+r*sin(a)*(fitted?.12:1),y,z*seam+r*cos(a)*(fitted?.12:1)];
        });
    }
    if(!jacket)panel='body';
    if(greet){
      const band=pattern([[98.7,4.27,4.52],[97.8,4.42,4.76],[94,4.25,4.56],[91.3,3.67,4.16],[90.3,3.48,3.88]]);
      surface(band,ink,0,22,11);
      // Keep the R on the cuff through the wrist roll, following the
      // taper and curvature of the woven band.
      function stripe(x0:number,y0:number,x1:number,y1:number,w:number){
        const dx=x1-x0,dy=y1-y0,scale=w/Math.hypot(dx,dy);
        surface((j,t)=>{
          const x=x0+dx*t-j*dy*scale,y=y0+dy*t+j*dx*scale;
          const angle=wave?-.56-.082*x-.18*y:-.68+.24*x;
          const h=wave?.49+.141*x-.041*y:.51+.131*y;
          const [px,py,pz]=band(angle,h);
          return [px+.16*sin(angle),py,pz+.16*cos(angle)];
        },ice,0,2,6,1);
      }
      stripe(-1.65,-1.02,1.09,-1.02,.31);
      stripe(-.66,-1.14,-1.41,1.45,.37);
      stripe(.86,-1.05,1.48,-.49,.39);
      stripe(1.32,-.48,-.31,.18,.36);
      stripe(-.21,.06,1.22,1.36,.38);
      cut([[97.6,4.51,4.84],[97.2,4.46,4.78]],trim,metallic,22,1);
      cut([[91.8,3.91,4.36],[91.45,3.82,4.27]],trim,metallic,22,1);
    }else{
      cut([[97,4.11,4.4],[96.4,4.33,4.59],[92.4,3.7,3.89],[91,3.4,3.76]],ink);
      cut([[94.3,4.13,4.45],[93.5,4.02,4.29]],trim,metallic);
    }
    panel='body';
    // Let the glove clear the thigh at the inward idle extreme on the
    // narrow frame. The adjustment starts below the wristband.
    if(femme&&kit.build===0&&!(hoodie&&s>0)&&!wave){
      const wristPose=pose;
      pose=p=>{
        const tilt=Math.min(1,Math.max(0,(91-p[1])/4.6));
        return offset(wristPose(p),[s*tilt,0,tilt]);
      };
    }
    if(greet){
      const wrist=pose;
      pose=([x,y,z])=>{
        // Flatten the metacarpals beyond the padded cuff. Rest the
        // second palm on the front of the waistband.
        const palm=Math.max(0,Math.min(1,(91-y)/5));
        const reach=Math.max(0,87-y);
        const p=wrist([x*(1-.19*palm),y,z*(1+.04*palm)]);
        return wave?offset(p,[0,.11*reach,0]):
          offset(p,[-1.88*palm+.17*reach,-1.12*palm+.11*reach,1.76*palm-.13*reach]);
      };
    }
    cut([[92,2.92,3.45],[89,3.11,4.48],[86,3.29,4.55],[84,3.27,4.23],[83,2.67,4.14],[82.4,.1,.1]],rubber);
    if(greet){
      cut([[91.3,3.57,4.05],[90.2,3.6,4.2],[87.8,3.42,4.51],[86.2,3.19,4.36]],ink,0,18,4);
      // Piping follows the glove around the edge of the palm.
      surface((u,v)=>{
        const a=s*(.38+2.12*v);
        return [3.43*sin(a),85.51+.66*sin(PI*v)+u,4.66*cos(a)];
      },trim,0,1,14,.26);
    }else{
      strand([s*2.88,90,2.1],[s*3.11,85,-2],.54,trim);
      round(s*3.11,87.49,0,.73,3.41,3.12,base);
      strand([s*3.69,89.31,1.88],[s*3.69,85.94,-1.65],.32,ice);
    }
    // Tilt each ring with the phalanx so the pads keep their thickness
    // as the fingers curl inwards. Local X always faces the back of the hand.
    function digit(rings:[number,number,number,number,number][]){
      const start=vertexCount*stride;
      surface((u,v)=>{
        const [x,y,z,r,flex]=rings[Math.round(v*(rings.length-1))];
        const side=r*(greet&&v>.65?Math.min(.82,sin(u)):sin(u))*(greet?1.21:1);
        return [s*(x+side*cos(flex)),y-side*sin(flex),z+r*cos(u)];
      },skin,dermis,10,rings.length-1);
      if(greet){
        // A flatter nail bed and a sliver of reflected light on the tip.
        for(let k=start;k<vertexCount*stride;k+=stride){
          const u=vertices[k+9],v=vertices[k+10];
          if(u>.55&&u<.76&&v>.66&&v<1)vertices[k+8]=v>.88?.41:.33;
          if((v>.21&&v<.24)||(v>.53&&v<.55))vertices[k+7]+=.09;
        }
      }
    }
    for(let i=0;i<4;i++){
      const dz=3.12-i*2.1, rise=[.15,0,.24,.79][i];
      const length=[.95,1,.92,.75][i], radius=[.93,.98,.91,.79][i];
      if(greet){
        // Each leather finger opening runs into the palm. Follow the
        // knuckles down to the first section of the exposed finger.
        cut([[86.2,2.02,1.5,s*1.03],[84.2,1.92,1.44,s*.66],[83.1,1.75,1.32,s*.31],
          [81.04,1.39,1.21,s*.17],[80.81,.93,.85,s*.16]],rubber,0,10,7,
          ([x,y,z])=>[x,y+rise,z+dz]);

        // Keep the three joints in a shallow fan. On the hip the palm
        // rests on cloth, so its fingertips only turn in at the last pad.
        const fan=wave?[.26,.024,.03,.047][i]:[-.02,.01,.03,.07][i];
        const lift=wave?[.27,.74,.81,.92][i]:[.74,.72,.68,.61][i];
        const ray=(d:number,r:number):[number,number,number,number,number]=>{
          const pip=Math.max(0,d-2.79),dip=Math.max(0,d-5.1);
          const height=.05*d+.39*pip+.31*dip;
          const angle=.05+.34*Math.min(1,pip*1.62)+.18*Math.min(1,dip*1.41);
          return [.12-lift*height,83+rise-d*length*(wave?1:.88),dz+fan*d,radius*r,lift*angle];
        };
        digit([ray(0,.95),ray(1.3,1.14),ray(2.52,1.08),ray(2.88,1.13),ray(3.16,1.02),
          ray(4.15,.99),ray(4.92,.95),ray(5.24,1),ray(5.68,.93),ray(6.22,.95),
          ray(6.69,.89),ray(7,.68),ray(7.18,.39),ray(7.23,.01)]);
        continue;
      }
      round(s*1.54,84.31+rise,dz,1.98,2.27,1.28,rubber,0,10,6);
      strand([s*2.88,86.29+rise,dz],[s*2.23,82.64+rise,dz-.11],.26,i===0?trim:silver);
      round(.64*s,83+rise,dz,1.8,1.63,1.11,ink,0,10,6);
      const curl=hoodie&&s<0?[.94,1,1.025,1.05][i]:[.69,1,1.13,1.25][i];
      const pad=(down:number,inward:number,r:number,flex:number):[number,number,number,number,number]=>
        [.84-inward*curl*length,83+rise-down*length,dz+down*(.04-.06*i),radius*r,flex*curl];
      if(hoodie&&s<0){
        digit([pad(0,0,1,0),pad(1.53,.23,.94,.18),pad(2.43,.86,.94,.87),
          pad(2.77,1.36,.93,1.26),pad(2.91,2.49,.84,1.47),pad(2.84,3.32,.8,1.74),
          pad(2.31,3.87,.77,2.28),pad(1.46,4.17,.66,2.74),pad(1.1,4.19,.41,2.97),pad(.91,4.15,.01,3.06)]);
      }else digit([pad(0,0,1,0),pad(2,.03,.94,.06),pad(3,.19,.99,.25),
        pad(3.42,.34,.97,.45),pad(4.59,1.04,.84,.59),pad(5.03,1.36,.86,.75),
        pad(5.78,2.19,.79,.92),pad(6.09,2.61,.69,.97),pad(6.26,2.89,.43,1),pad(6.34,3.04,.01,1)]);
    }
    if(!greet||wave)round(-1.59*s,86.79,4,1.84,2.54,1.66,ink);
    if(wave){
      round(1.47,85.57,.2,1.43,3.36,3.7,rubber,0,16,8);
      round(2.47,85.64,4.86,1.81,2.25,1.93,ink);
      // The thumb opens across the palm. Tilt its sections in both axes
      // to retain the pad volume at the bent interphalangeal joint.
      const thumb:Point[]=[[1.54,86.74,4],[2.14,85.9,4.95],[2.92,85.26,5.6],
        [3.54,84.78,6.15],[4.24,84.4,6.67],[4.84,84.24,7.24],[5.24,84.28,7.74],
        [5.59,84.34,8.14],[5.96,84.39,8.45],[6.13,84.42,8.59]];
      const start=vertexCount*stride;
      const radii=[.84,1.31,1.34,1.46,1.39,1.41,1.35,1.07,.67,.01];
      surface((u,v)=>{
        const i=Math.round(v*(thumb.length-1));
        const axis=diff(thumb[Math.min(i+1,thumb.length-1)],thumb[Math.max(0,i-1)]);
        const a=normal(axis,[0,1,0]),b=normal(axis,a);
        const ring=thumb[i];
        const point=(j:number)=>ring[j]+radii[i]*(sin(u)*a[j]+cos(u)*b[j]);
        return [point(0),point(1),point(2)];
      },skin,dermis,10,thumb.length-1);
      for(let k=start;k<vertexCount*stride;k+=stride){
        const u=vertices[k+9],v=vertices[k+10];
        if(v>.43)vertices[k+8]=.21;
        if(v>.62&&u>.2&&u<.7)vertices[k+8]=.37;
      }
    }else if(greet){
      round(-2.94,88.01,2.14,2,2.54,1.78,ink);
      digit([[-2.31,88.94,2,1.24,1.15],[-3.12,88.41,2.24,1.31,1.17],[-4.44,88.12,1.98,1.18,1.24],
        [-5.51,87.38,1.79,1.21,1.16],[-6.32,86.91,1.31,1.08,1.1],[-7.06,86.42,.84,.9,1.02],
        [-7.41,86.15,.39,.62,.96],[-7.74,85.86,.16,.01,.88]]);
    }else digit([[-1.54,86.74,4,1.38,.26],[-2,85.42,4.54,1.31,.29],[-2.44,84.12,5.08,1.18,.27],
      [-2.68,83.37,5.22,1.21,.19],[-2.78,82.25,5.19,1.08,-.06],[-2.69,81.52,5.07,1.06,-.2],
      [-2.58,81.09,4.99,.91,-.23],[-2.5,80.8,4.92,.59,-.23],[-2.45,80.63,4.9,.01,-.23]]);
    if(!greet)for(let i=0;i<3;i++)strand([3.11*s,87.43+i*.82,1.4],[3.21*s,86.7+i*.82,-1.7],.18,i===2?trim:silver);

    joint=0;
    panel='legs';
    const legStart=vertexCount;
    const leg=(y:number):Point=>{
      // Left leg bears the weight, right knee bends slightly forward.
      const bend=sin(Math.min(1,Math.max(0,(92-y)/82))*PI);
      return [s*(9.42+(92-y)*.118)+1.5+1.59*bend,y,
        (y>49?(86-y)*.12:4.44-(49-y)*.22)-s*(92-y)*.096+(s<0?2.16:-1.6)*bend];
    };
    pose=([x,y,z])=>{
      const flex=Math.exp(-((y-65)**2)/130);
      const calf=Math.exp(-((y-36)**2)/61);
      const cap=Math.exp(-((y-49)**2)/16);
      return offset(leg(y),[x*fit*(1+.08*flex+.068*calf),0,z*(1+.06*flex+.055*calf)+cap*.67]);
    };
    // Meet the knit with one continuous curve. The stance offsets apply
    // below the hip, but both panels must share the same arc above it.
    const yoke=(p:Point,a:number,blend:number,width:number,depth:number,offset:number):Point=>{
      const [x,y,z]=p,[cx,,cz]=leg(y);
      const u=(1+s*sin(a))*.5;
      const t=Math.max(0,Math.min(1,(y-84)/8));
      const ease=t*t*(3-2*t);
      const band=95-y;
      const half=width+ease*((17.28+.46*band)*fit-width);
      const deep=depth+ease*(11.15+.41*band-depth);
      const arc=cos(a)*Math.sqrt((1+u)/Math.max(.001,4*u));
      const thigh=Math.exp(-((y-65)**2)/130);
      const tx=(1.5-cx+s*(half*u-.42))/(fit*(1+.08*thigh));
      const tz=(arc*deep+offset-ease*(offset+.81))/(1+.06*thigh)-cz;
      return [x+(tx-x)*blend,y,z+(tz-z)*blend];
    };
    const high=kit.shoes===2||kit.shoes===4||kit.shoes===6;
    if(!shorts){
      const bag=cargo?2.91:2.13;
      if(capri)cut([[41,5,5.51],[36,5.51,6.41],[30,4.42,5.64],[23,3.54,4.52]],skin,dermis);
      const capriFit:Ring[]=[[43,5.06,5.7],[37,5.84,6.81],[33,5.32,6.86]];
      cut([[95,7.6,9.2],[91,8.66,10.6],[85,9.41,11.64],[78,9.12,11.1],[73,8.52,10.3],
        [65,7.49,8.9],[57,6.03,7.33],[52,5.13,6.21],[49,5.1,6.33],[46,4.58,5.64],
        ...capri?capriFit:([[42,4.87,5.37],[38,5.57,6.13],[34,5.36,6.74],[29,4.27,5.34],[21,3.39,4.3],[15,3.38,4],[12,3,3.71]] as Ring[])],
        white,trouser,jog?34:26,jog?53:38,([x,y,z],a,v)=>{
          if(!jog){
            // The two-layer tights close inside the outer short.
            if(kit.legs===0&&y>69){
              const inside=Math.max(.31,1-(y-69)*.23);
              return [x*inside,y,z*inside];
            }
            if(y<=77)return [x,y,z];
            const t=Math.min(1,(y-77)/10);
            return yoke([x,y,z],a,t*t*(3-2*t),19.52,12.14,-1.15);
          }
          // Fabric drapes from the hip. Local folds collect behind the
          // knee and above the cuff instead of repeating up the thigh.
          const tuck=high&&!sample?Math.max(0,Math.min(1,(y-17.5)/4)):1;
          const waist=Math.min(1,Math.max(0,(96-y)/15));
          const ridge=(d:number,span:number)=>Math.exp(-d*d/span);
          const knee=y-48+s*1.35;
          const front=cos(a),side=s*sin(a);
          const creases=.47*ridge(knee+side*4,11)-.35*ridge(knee+4.4+side*4,10)
            +(.62-.22*front)*ridge(knee-7+3.8*side,13)
            +.48*ridge(y-23-2.9*side,6)-.28*ridge(y-26-2.9*side,7)
            +.38*ridge(y-30+3*side,7);
          const upper=y-68+side*6.7+s*1.14;
          const tension=.45*ridge(upper,12)-.39*ridge(upper+3.9,10)+.47*ridge(upper+10,9);
          const drape=.36*sin(a*7+s*v*5)+.17*cos(4*a+v*7)+tension;
          const r=tuck*(bag*(.34+.66*waist)+waist*(drape+1.32*creases));
          const px=x+r*sin(a),pz=z+r*cos(a);
          if(y<=71)return [px,y,pz];
          const t=Math.min(1,(y-71)/12);
          return yoke([px,y,pz],a,t*t*(3-2*t),18.3+2.9*waist,11.46+waist*2.35,-1.08+side*.37);
        });
    }else {
      cut([[78,8.94,10],[71,8.17,9.99],[66,7.61,9.1],[61,6.68,7.4],[54,5.34,6.61],[50,5.2,6.68],[47,4.71,5.23],
        [43,5.35,5.7],[37,5.62,6.72],[33,5.03,6.35],[26,3.8,4.41],[19,3.22,4.1]],skin,dermis,24,32,([x,y,z],a)=>{
        const side=s*sin(a),front=cos(a);
        const ridge=(h:number,w:number)=>Math.exp(-((y-h)**2)/w);
        // The medial quad drops closer to the knee. Offset the two
        // calf heads above the Achilles and carry the shin to the sock.
        const outer=ridge(64,74)*Math.max(0,side+.37*front);
        const inner=ridge(55,17)*Math.max(0,-side+.6*front);
        const patella=ridge(49,7)*Math.max(0,front)**4;
        const calf=ridge(36+side*1.47,42)*Math.max(0,-front+.37*abs(side));
        const shin=ridge(35,75)*Math.max(0,front+.14*side)**8;
        const r=(femme?.79:1)*(.88*outer+.96*inner+.75*patella+1.29*calf+.44*shin);
        if(!fittedHead)return [x+sin(a)*r,y,z+front*r];
        // Ease the two calf heads down into the upper sock. Carry
        // most of the volume behind the shin rather than bowing it.
        const thigh=ridge(65,63),knee=ridge(49,17),bell=ridge(36,58);
        const soleus=ridge(femme?26:28,52)*unit((y-22)/4);
        const width=1-.052*thigh+(femme?.115:.082)*knee-.032*bell
          +.195*soleus-(femme?.059:.091)*ridge(41,29);
        const depth=1+(femme?.016:-.024)*thigh-(femme?.133:.124)*bell-.038*knee
          +(femme?.118:.17)*ridge(46,10)-.077*ridge(51,10)
          +(femme?.142:.01)*soleus-.072*ridge(33,38)
          +(femme?.065*ridge(58,31):-.034*ridge(56,18));
        const groove=ridge(37,56)*Math.max(0,-front)**6;
        const tibia=ridge(34,72)*Math.max(0,front-.26*side)**10;
        const relief=.28*tibia-.32*groove;
        const dz=-.54*ridge(49,18)-.23*soleus+.12*ridge(56,24);
        return [(x+sin(a)*(r+relief))*width,y,(z+front*(r+relief))*depth+dz];
      });
      const hem=split?73:basket?51:63;
      const shape:Shape=([x,y,z],a,v)=>{
        const lift=split?v**3*Math.sin(a)**8*3.4:0;
        const fold=v*(.4*sin(9*a)+.17*cos(12*a));
        const height=y+v*(hem-63)+lift;
        const px=x+fold*sin(a),pz=z+fold*cos(a);
        if(height<=77)return [px,height,pz];
        // Merge the panels above the inseam, then nest their top edge
        // beneath the belt. Keep each outside stripe on its own leg.
        const t=Math.min(1,(height-77)/8);
        return yoke([px,height,pz],a,t*t*(3-2*t),20.53,13.41,-.64+.18*s*sin(a));
      };
      cut([[96,8.1,9.35],[90,9.48,11.93],[83,10.49,13.2],[76,10.82,13.12],[68,10.67,12.41],[63,10.91,12.47]],white,trouser,32,18,shape);
      cut([[64,10.97,12.6],[62.7,10.95,12.63]],trim,0,32,3,(p,a)=>shape(p,a,1));
      if(basket)cut([[54,11.02,12.61],[53,11.14,12.66]],ice);
    }
    if(capri)cut([[34.4,5.6,6.95],[33,5.55,7.02]],trim);
    if(cargo){
      cut([[76,1.66,6.4,10.7*s],[72,3.21,6.12,10.71*s],[64,3.44,6.24,10.19*s],[62,.18,4,10.22*s]],base);
      cut([[76.5,2.1,6.56,10.98*s],[73,3.15,6.33,11.22*s],[71.7,3.26,6.22,11.02*s]],ink);
      round(14.1*s,73.22,.25,.5,.75,.72,silver,metallic);
      strand([12.83*s,71.9,3.31],[12.33*s,64.9,3.25],.55,trim);
      cut([[48.1,8.76,9.95],[46.9,8.98,10.05],[45.3,8.9,9.89]],ink);
      cut([[47.5,9.03,10.18],[47.1,9.08,10.18]],trim);
    }
    if(kit.legs===0){
      cut([[96,8.27,9.24],[90,9.37,11.86],[84,10.36,13],[75,10.93,12.31],[70,10.76,12.11]],
        base,0,26,14,([x,y,z],a,v)=>{
          const p:Point=[x+.34*sin(17*v+a)*v,y+v*v*.93*cos(2*a),z+.53*sin(a*7+1.87*v)*v];
          const t=Math.min(1,Math.max(0,(y-75)/8));
          return yoke(p,a,t*t*(3-2*t),20.31,13.11,-.86);
        });
      cut([[71.34,10.96,12.41],[69.83,10.92,12.41]],ink,0,30,3,([x,y,z],a)=>[x,y+.93*cos(2*a),z]);
      cut([[70.32,11,12.51],[69.8,11,12.51]],trim,0,30,2,([x,y,z],a)=>[x,y+.93*cos(2*a),z]);
      strand([s*7,92,6.1],[s*7.88,71,8.62],.15,trim,0,[s*1.6,0,-1]);
      strand([s*8.46,88,5.63],[s*1.06,72.56,12.26],.92,ice,0,[s*1.23,.55,1],.11);
    }
    panel='body';
    if(fittedHead&&shorts){
      // Turn the top of the knit inside the shin. Taper toward the
      // Achilles, leaving a little room at the ankle above a low shoe.
      cut([[24.5,3.24,3.86],[23.8,4.28,5.21],[23.36,4.32,5.25],
        [20.9,4.03,4.88],[16,3.42,4.25],[13,3.51,4.36],[9,3.52,4.13],[7.81,3.37,4.13]],ice,0,24,24);
      cut([[22.73,4.33,5.26],[21.67,4.21,5.11]],trim,0,24,1);
      cut([[20.93,4.09,4.97],[20.42,4.04,4.9]],ink,0,24,1);
    }else{
      const cuff=jog&&!high?5.43:4.2;
      cut([[jog?16:24,cuff,5.14],[13,cuff,4.71],[7.81,3.95,4.36]],jog?ink:ice);
      for(const n of [19.9,21.8])if(!jog)cut([[n,4.34,5.31],[n-1.11,4.33,5.26]],n<20?ink:trim);
    }

    panel='shoes';
    if(sample && (sample!=='shoes'||s<0))continue;
    // High-tops, street trainer and sprint spike share one foot anchor.
    const air=kit.shoes===3, trail=kit.shoes===4, circuit=kit.shoes===5, sky=kit.shoes===6;
    const street=kit.shoes===1||air;
    const height=street?4.6:high?3.6:2.9;
    // A single shoe sits on its own turntable in the catalogue.
    // Anchor the sole on the ground, but let the boot collar follow
    // the shin's lean so the sock cannot protrude through the tongue.
    pose=sample ? p=>p : ([x,y,z])=>{
      const pivot=high?Math.max(10,y):10;
      return offset(leg(pivot),rotate([x,y-pivot,z],s*(s===1?.36:.41)));
    };
    // A soft contact patch follows each outsole in the same projection.
    // The source is premultiplied in the shader, no second scene or pass.
    if(!sample)surface((u,v)=>[u*10.4,.05,6.1+(v-.5)*38],ink,ground,1,1,1);
    // Inspect the actual shoe on the right foot, excluding the contact
    // shadow. Remember its centre of rotation and the index range only.
    const first=indexCount,shoeStart=vertexCount;
    const toe:Shape=([x,y,z])=>[x*(1+.08*sin(z*.3)),y+Math.max(0,z-13)*.24,z];
    cut([[height,5.84,14.4,0,6],[1.39,6.2,14.53,0,6],[.51,6,14.41,0,6],[.22,.1,.1,0,6]],ink,0,28,8,toe);
    cut([[height+.3,5.81,14.09,0,6],[height-.31,6.12,14.69,0,6],[1.46,6.12,14.71,0,6]],trail?base:air?trim:ice,0,28,6,toe);
    cut([[high?17.6:11,high?5.04:4.2,5.73,0,high?-.16:-.87],[high?14:10,5.27,6.52,0,high?-.46:-.79],[9,5.31,7.84,0,.2],[7.28,5.42,11.33,0,3.7],[height+.91,5.71,13.95,0,6.03],[height,5.83,14.43,0,6]],white,footwear,28,18,toe);
    if(air){
      round(0,3.63,-3.72,6.21,1.82,5.64,silver,metallic);
      for(const r of [-1,1])for(let i=0;i<5;i++){
        round(r*5.63,2.89,2.93*i-1,.85,1.22,1.44,ink);
        round(r*5.93,2.92,2.93*i-1,.63,.89,1.21,trim,metallic);
      }
    }
    if(trail){
      for(const z of [-3,1,5,9,13,16])round(0,.92,z,5.99,.84,1.05,rubber);
      for(const r of [-1,1])for(let i=0;i<3;i++)
        strand([r*4.03,9.86-i*.68,2.31+i*3.01],[r*5.74,2.71,5.91+i*3.08],.82,trim,0,[r*.78,0,0]);
    }
    if(circuit||sky){
      const offset=sky?7:0;
      for(let j=0;j<2;j++){
        const y=offset+10.72-3.74*j;
        cut([[y,5.32,6.86,0,sky?-.55:.96+4*j],[y-2.41,5.77,7.74,0,sky?-.3:2.33+4*j]],j?ink:base);
        round(4.99*s,y-1.11,sky?1.67:2.96+4*j,.82,1.04,2.17,trim,metallic);
      }
    }
    if(!kit.shoes) {
      for(const r of [-1,1]){
        strand([r*4.83,6.9,-4.24],[r*5.68,4.2,12.1],1.28,base,0,[r*.59,-.3,1],.38);
        strand([r*3.48,7.88,-4.19],[r*5.4,4.26,12.22],.89,ice,0,[r*1.78,-.2,1],.43);
      }
    }
    cut([[high?17.93:11.5,high?5.14:4.22,5.96,0,high?-.16:-.88],[high?16:10.47,high?5.34:5.07,6.64,0,high?-.32:-.89]],high?trim:ink,0,28,4,toe);
    // Shaded inner lining below the collar, visible from above.
    const collarHeight=high?17.9:11.46;
    cut([[collarHeight,high?5.12:4.19,5.94,0,high?-.16:-.88],[collarHeight-.7,high?4.7:3.88,5.36,0,-.52],
      [collarHeight-2.9,3.8,4.76,0,-.54],[collarHeight-3.2,.1,.1]],ink,0,24,5);
    for(const r of [-1,1]){
      strand([r*4.43,7.28,-4],[r*5.31,height+.42,11.2],.88,trim,metallic,[r*.98,0,0],.33);
      strand([r*4.92,8.24,-3],[r*5.64,height+2.72,7.31],.58,ink,0,[r*.71,0,0],.12);
      if(street)round(r*5.01,2.8,.24,1.22,.95,4.44,trim,metallic);
    }
    if(!circuit){
      // A tongue and two offset rows of crossed laces follow the instep.
      strand([0,10.3,5.71],[0,6.62,13.43],2.96,high?base:ink,0,[0,-.96,0],1.38);
      for(let i=0;i<5;i++){
        const y=10.71-.73*i, z=5.13+i*1.78;
        for(const r of [-1,1]){
          strand([r*3.03,y,z],[-r*2.88,y-.41,z+1.45],.28,street?ink:white,0,[0,1.21+.18*r,.24]);
        }
      }
    }
    if(!kit.shoes)for(const dz of [10,12,14])round(0,.59,dz,3.2,.46,.54,silver,metallic);
    for(const r of [-1,1]){
      strand([r*4.12,height+.37,-4],[r*5.61,height+3.16,4.42],.55,ice,0,[r*.74,.52,.62],.22);
      strand([r*4.33,height+4,-5.27],[r*4.86,height+1.24,13.2],.54,trim,0,[r*1.69,.06,.02],.22);
    }
    if(!sample&&s>0)shoe={first,count:indexCount-first,center:pose([0,0,6])};
    if(sides)sides.push({
      sign:s,arm:armStart,leg:legStart,shoe:shoeStart,end:vertexCount,
      shoulder:armPose([0,143,0]),elbow:armPose([0,hoodie&&s>0?115:117,0]),wrist:armPose([0,92,0]),
      hip:leg(92),knee:leg(49),ankle:leg(10)
    });
  }
  return pack();
}
