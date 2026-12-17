import { choices, hasVisor, type Look } from '../settings.ts';
import { braidDye, palette, stride, tailor, type Model } from './mesh.ts';

function smooth(a:number,b:number,value:number){
  const t=Math.max(0,Math.min(1,(value-a)/(b-a)));
  return t*t*(3-2*t);
}

// The Studio normal is undefined at the poles of a closed strand. Recover
// it from the first adjacent triangle with area before applying the pose.
function poles(v:Float32Array,indices:Uint16Array){
  const count=v.length/stride;
  if(!Number.isInteger(count)||!count||count>65535||!indices.length||indices.length%3)
    throw Error('Invalid replay head size');
  for(let i=0;i<indices.length;i++){
    const p=indices[i]*stride;
    if(p>=v.length)throw Error('Invalid replay head index');
    if(v[p+3]||v[p+4]||v[p+5])continue;
    const a=indices[i-i%3]*stride,b=indices[i-i%3+1]*stride,c=indices[i-i%3+2]*stride;
    const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
    const u=v[c]-v[a],w=v[c+1]-v[a+1],d=v[c+2]-v[a+2];
    const nx=y*d-z*w,ny=z*u-x*d,nz=x*w-y*u;
    const length=Math.hypot(nx,ny,nz);
    if(length){
      v[p+3]=nx/length;
      v[p+4]=ny/length;
      v[p+5]=nz/length;
    }
  }
}

// Build once for the explicitly enlarged replay. Only joint 15's portrait
// stores (u, v, hairline or projection mask) in the colour slot. Every other slot is sRGB.
export function replayHead(look:Look,head?:Model){
  for(const key of Object.keys(choices) as (keyof Look)[]){
    const value=look[key];
    if(!Number.isInteger(value)||value<0||value>=choices[key].length)throw Error('Invalid replay look');
  }
  const {vertices:v,indices}=tailor(look,'face','sprint',head);
  poles(v,indices);
  const vertices=new Float32Array(v.length/stride*10);
  const dyes=palette(look);
  const shield=hasVisor(look.accessory);
  const lens=look.accent===3?[254/255,68/255,163/255]:[18/255,109/255,247/255];
  const pony=look.hair===2;
  // A lower tie on the fitted skull needs a steeper launch to clear the
  // hoodie when the torso folds forward out of the blocks.
  const angle=pony?(head?1.34:1.16):.95,c=Math.cos(angle),s=Math.sin(angle);
  for(let p=0,q=0;p<v.length;p+=stride,q+=10){
    const code=v[p+11],joint=Math.floor(code/16),finish=code%16;
    const tail=joint===3;
    if(joint!==2&&!(tail&&(finish===6||finish===7)))throw Error('Invalid replay head joint');
    // +Z forward in centimetres becomes +X down the track in half centimetres.
    // Keep the neck joint at 155 cm, and the rear crown above the hood.
    let x=2*(v[p+2]+1),y=2*(v[p+1]-155);
    let nx=v[p+5],ny=v[p+4];
    if(!nx&&!ny&&!v[p+3])ny=1; // Unused vertex on a fully collapsed cap.
    if(tail){
      // Swing only the free lengths behind their fixed cuff. The film rig
      // already animates joint 16 about (-18,46) with the athlete's gait.
      const dx=x+(pony?24:18),dy=y-(pony?44:48);
      x=(pony?-24:-18)+c*dx+s*dy;
      y=(pony?46:48)-s*dx+c*dy;
      const normalX=nx;
      nx=c*nx+s*ny;
      ny=-s*normalX+c*ny;
    }
    // Sit the anatomical jaw 2.5 cm lower and 1.5 cm ahead of the
    // legacy pivot. Both joints move together, including the moving tips.
    vertices[q]=x+(head?3:0);
    vertices[q+1]=y-(head?5:0);
    vertices[q+2]=-2*v[p];
    vertices[q+3]=nx;
    vertices[q+4]=ny;
    vertices[q+5]=-v[p+3];
    const red=v[p+6],t=v[p+10];
    if(finish===1||finish===13){
      vertices[q+6]=v[p+9];
      vertices[q+7]=t;
      // The anatomical mask blends paint into the selected skin at the
      // temples and ears. The procedural head carries a hairline instead.
      vertices[q+8]=finish===13?v[p+7]:red;
      vertices[q+9]=finish===13?15.8125:15.0625;
      continue;
    }
    const fade=finish===11?smooth(.62,1,t)*(.32+.36*(1-smooth(167,174,v[p+1]))):0;
    for(let k=0;k<3;k++){
      const dye=finish===5&&shield?lens[k]:red<0?dyes[(-red-1)*3+k]:v[p+6+k];
      vertices[q+6+k]=finish===7&&red===-4?braidDye(dye,v[p+7],k):dye+fade*(dyes[6+k]-dye);
    }
    let tag:number;
    switch(finish){
      case 0: tag=look.accessory===2?.375:0;break;
      case 5: tag=look.accessory===5?.625:.5;break;
      case 6: tag=.3125;break;
      case 7: case 11: tag=.25;break;
      case 8: tag=.1875;break;
      default: throw Error('Invalid replay head material');
    }
    vertices[q+9]=(tail?16:15)+tag;
  }
  if(!vertices.every(Number.isFinite))throw Error('Invalid replay head vertex');
  return {vertices,indices};
}
