import type { Look } from '../settings';

// Cross-sections in centimetres. Offsets move the centre of each limb,
// independent of its girth. Keep the shoe line and neck seam stationary.
type Section = [y:number,width:number,depth:number,forward:number,up:number,out?:number];
function profile(keys:Section[]){
  const table=new Float32Array(152*5);
  for(let i=1;i<keys.length;i++){
    const a=keys[i-1],b=keys[i],p=keys[i-2]??a,q=keys[i+1]??b;
    for(let j=1;j<=5;j++){
      const from=a[j]??0,to=b[j]??0,n=b[0]-a[0];
      const m=(to-(p[j]??0))*n/(b[0]-p[0]),r=((q[j]??0)-from)*n/(q[0]-a[0]);
      for(let h=0;h<=n;h++){
        const t=h/n;
        table[(a[0]+h)*5+j-1]=from+(to-from)*t*t*(3-2*t)+t*(1-t)*((1-t)*m-t*r);
      }
    }
  }
  return table;
}

export function fitBody(vertices:Float32Array,kit:Look,welcome=false){
  const f=!!kit.model;
  // Flared shorts and pocketed track pants need clearance at the glove.
  const cargo=kit.legs===4;
  const clearance=(cargo?7.85:[5,7].includes(kit.legs)?3.4:4.8)+(1-kit.build)*1.15;
  const torso=profile([
    [21,1,1,0,0],[22,1,1,0,0],[24,1,1,0,0],[34,f?.98:.89,.9,.6,0,f?.21:1.65],
    [43,1,1,.1,.4],[49,1,1,-.3,.8],
    [61,f?.93:.87,f?.95:.89,.25,1.6,f?.42:1.05],
    [71,f?1:.97,f?1:.95,.7,2.5],[74,f?1:.97,f?1:.95,.7,2.5],[83,f?1:.97,1,0,2.4],
    [92,f?1:.97,1,-.6,1.6],[99,1,f?1.1:1,.1,1.1],
    [108,f?1.05:.92,f?1.22:1,1.6,.6],[116,f?.99:.87,f?1.21:1.04,2.2,.4],
    [127,f?.91:.79,1,2.1,.4],[135,f?.86:.77,.98,1.6,0],
    [143,f?.88:.81,.99,.7,-.45],[150,1,1,0,0],[151,1,1,0,0]
  ]);
  // The pelvis sits 1.5 cm to the right of centre. Offset the paired
  // wrists rather than splaying both arms to clear the right thigh.
  const arm=profile([
    [60,1,1,-5,-6,(f?-4:-6)+clearance],[84,1,1,-5,-6,(f?-4:-6)+clearance],
    [94,f?.85:.76,.85,-3,-5,(f?.2:1.4)+clearance*.78],
    [104,f?.83:.75,.8,-.7,-4,(f?1.2:2.3)+clearance*.58],
    [115,f?.83:.76,.8,1,-2.9,(f?1.2:2.3)+clearance*.23],
    [127,f?.89:.81,.89,1.5,-1.2],[137,f?.9:.83,.96,1,-.85],
    [143,f?.91:.84,1,.6,-.55],[150,1,1,0,0],[151,1,1,0,0]
  ]);
  const braced=kit.top===3?profile([
    [60,1,1,0,0],[96,1,1,0,0],[105,1,.98,1,0],
    [119,.92,.9,1,0],[138,f?.9:.83,.96,1,-.85],
    [143,f?.91:.84,1,.6,-.55],[150,1,1,0,0],[151,1,1,0,0]
  ]):null;
  // The extended forearm runs along Z, all the way to the open palm.
  // Preserve its reach and avoid wrist taper along the wrong axis.
  const wave=welcome&&braced?profile([
    [60,.9,1,0,-1],[109,.9,1,0,-1],[122,.9,1,0,-1],
    [137,f?.9:.83,.96,1,-.85],[143,f?.91:.84,1,.6,-.55],
    [150,1,1,0,0],[151,1,1,0,0]
  ]):null;
  for(let i=0;i<vertices.length;i+=12){
    const joint=Math.floor(vertices[i+11]/16), y=vertices[i+1];
    if(joint===2||y<=22||y>=150)continue;
    const x=vertices[i],z=vertices[i+2],side=x<0?-1:1;
    const field=joint===3?(braced&&x>0?braced:wave??arm):torso;
    const h=Math.floor(y),k=5*h,t=y-h;
    const dw=field[k+5]-field[k],dd=field[k+6]-field[k+1],df=field[k+7]-field[k+2];
    const du=field[k+8]-field[k+3],ds=field[k+9]-field[k+4];
    const w=field[k]+dw*t,d=field[k+1]+dd*t;
    const shift=field===arm?Math.max(0,Math.min(1,(123-y)/25)):0;
    vertices[i]=x*w+side*(field[k+4]+ds*t)+1.65*shift*shift*(3-2*shift);
    vertices[i+1]=y+field[k+3]+du*t;
    vertices[i+2]=z*d+field[k+2]+df*t;
    // Inverse transpose of the local stretch and shear.
    const nx=vertices[i+3]/w,nz=vertices[i+5]/d;
    const ny=(vertices[i+4]-nx*(x*dw+side*ds-1.65*6/25*shift*(1-shift))-nz*(z*dd+df))/(1+du);
    const length=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
    vertices[i+3]=nx/length;
    vertices[i+4]=ny/length;
    vertices[i+5]=nz/length;
  }
}
