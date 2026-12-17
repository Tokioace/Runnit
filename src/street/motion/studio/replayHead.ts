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

// The foot pitches about its ankle. Only the convex hull of the side view
// can touch the track, even when the ankle folds past vertical on recovery.
function soleProfile(v:Float32Array,count:number){
  const points=Array.from({length:count},(_,i)=>10*i);
  points.sort((a,b)=>v[a]-v[b]||v[a+1]-v[b+1]);
  const hull:number[]=[];
  for(let side=0;side<2;side++){
    const start=hull.length;
    for(const i of points){
      while(hull.length>=start+2){
        const a=hull[hull.length-2],b=hull[hull.length-1];
        if((v[b]-v[a])*(v[i+1]-v[a+1])>(v[b+1]-v[a+1])*(v[i]-v[a]))break;
        hull.pop();
      }
      hull.push(i);
    }
    hull.pop();
    points.reverse();
  }
  return new Float32Array(hull.flatMap(i=>[v[i],v[i+1]]));
}

// Use the actual catalogue shoe twice. Convert Studio centimetres to the
// replay's half-centimetres, keeping each buckle on the outside of its ankle.
function replayShoes(look:Look,dyes:Float32Array){
  const {vertices:v,indices:faces}=tailor(look,'shoes');
  poles(v,faces);
  const count=v.length/stride;
  if(count>8192)throw Error('Replay shoe vertex budget');
  const vertices=new Float32Array(count*20),indices=new Uint16Array(faces.length*2);
  let floor=Infinity;
  for(let p=1;p<v.length;p+=stride)floor=Math.min(floor,v[p]);
  for(let foot=0;foot<2;foot++){
    const side=foot?-1:1,joint=foot?24:19;
    for(let p=0,q=foot*count*10;p<v.length;p+=stride,q+=10){
      vertices[q]=2*(v[p+2]+1);
      vertices[q+1]=2*(v[p+1]-floor)-16;
      vertices[q+2]=side*2*v[p];
      vertices[q+3]=v[p+5];
      vertices[q+4]=v[p+4];
      vertices[q+5]=side*v[p+3];
      if(!v[p+3]&&!v[p+4]&&!v[p+5])vertices[q+4]=1;
      const finish=v[p+11]%16;
      if(finish===10){
        vertices[q+6]=v[p+9];
        vertices[q+7]=v[p+10];
        vertices[q+9]=joint+.9375;
      }else{
        const red=v[p+6];
        for(let k=0;k<3;k++)vertices[q+6+k]=red<0?dyes[(-red-1)*3+k]:v[p+6+k];
        vertices[q+9]=joint;
      }
    }
    // Swapping the forward and lateral axes reverses the near winding.
    for(let i=0;i<faces.length;i+=3){
      const j=foot*faces.length+i;
      indices[j]=foot*count+faces[i];
      indices[j+1]=foot*count+faces[i+(foot?1:2)];
      indices[j+2]=foot*count+faces[i+(foot?2:1)];
    }
  }
  if(!vertices.every(Number.isFinite))throw Error('Invalid replay shoe vertex');
  return {vertices,indices,sole:soleProfile(vertices,count)};
}

// Build once for the explicitly enlarged replay. Joint 15's portrait
// stores (u, v, hairline or projection mask) in the colour slot.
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
  return {vertices,indices,shoes:()=>replayShoes(look,dyes)};
}
