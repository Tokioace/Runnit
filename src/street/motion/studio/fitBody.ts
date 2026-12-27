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
  // The short jersey exposes the obliques below the rib knit. Keep
  // the taper continuous with the pelvis across the belt.
  const cropped=f&&kit.top===3;
  const torso=profile([
    [21,1,1,0,0],[22,1,1,0,0],[24,1,1,0,0],[34,f?.98:.89,.9,.6,f?.54:.88,f?.21:1.65],
    [43,1,1,.1,f?2.1:3.25],[49,1,1,-.3,f?3.4:5.4],
    [61,f?.93:.87,f?.95:.89,.25,f?2.86:3.69,f?.42:1.05],
    [71,f?1:.97,f?1:.95,.7,2.5],[74,f?.983:.954,f?.953:.915,.7,2.5],
    [77,f?.968:.949,f?.93:.892,.59,2.5],[83,f?1.005:.969,f?.945:.884,.52,2.4],
    [89,f?1.012:.97,f?.977:.894,.13,1.9],
    [95,f?1.039:.989,f?1.083:1,.2,1.3],
    [99,f?(cropped?1.088:1.076):.981,f?1.171:1,.46,1.1],
    [104,f?(cropped?1.173:1.14):.948,f?(cropped?1.29:1.21):.977,1.21,.83],
    [109,f?(cropped?1.156:1.112):.914,f?(cropped?1.292:1.206):.97,2.2,.6],
    [116,f?1.003:.816,f?1.226:1.036,2.72,.4],
    [127,f?.92:.747,f?1.017:1.01,2.48,.4],[135,f?.869:.758,f?.975:.964,1.6,0],
    [143,f?.889:.801,.996,.7,-.45],[150,1,1,0,0],[151,1,1,0,0]
  ]);
  // The pelvis sits 1.5 cm to the right of centre. Offset the paired
  // wrists rather than splaying both arms to clear the right thigh.
  const arm=profile([
    [60,1,1,-5,f?-.78:-4.9,(f?-4:-6)+clearance],
    [81,1,1,-5,f?-.22:-4.55,(f?-4:-6)+clearance],
    [94,f?.78:.701,f?.79:.751,-3,f?1.92:-1,(f?1.42:2.9)+clearance*.78],
    [101,f?.874:.686,f?.829:.725,f?-2.14:-1.75,f?2.08:-.67,(f?-.64:2.61)+clearance*.66],
    [107,f?.932:.754,f?.873:.745,f?-1.34:-.52,f?1.11:-.12,(f?-2.13:.62)+clearance*.49],
    [114,f?.932:.776,f?.836:.752,f?.37:1.85,f?.21:.84,(f?-1.16:.39)+clearance*.26],
    [118,f?.945:.773,f?.89:.807,f?1.64:3.21,f?.51:.94,f?-.49:1.35],
    [124,f?.881:.738,f?.85:.732,f?1.84:2.43,f?-.21:.51,f?1.05:2.99],
    [130,f?.893:.799,.88,1.6,f?-1.25:-.56,f?.12:.68],
    [137,f?.9:.83,.96,1,f?-2.13:-.97],
    [143,f?.91:.84,1,.6,f?-2.62:-1.37,f?-.46:-.86],[150,1,1,0,0],[151,1,1,0,0]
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
