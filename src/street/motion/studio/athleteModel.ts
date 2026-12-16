import type {Model} from './mesh';

const materials=new Set([0,5,6,7,10,11,12,13]);

// RNH1 stores only the fitted, clothed surface. All positions are in cm.
// The first draw range is the removable visor, separate from the earrings.
export function athleteModel(data:ArrayBuffer,id:0|1):Model{
  const header=new DataView(data);
  if(data.byteLength<16||header.getUint32(0)!==0x524e4831)throw Error('Invalid athlete header');
  const count=header.getUint32(4,true),size=header.getUint32(8,true),opticsCount=header.getUint32(12,true);
  if(!count||count>65535||!size||size>300000||size%3||!opticsCount||opticsCount%3||opticsCount>=size||
    data.byteLength!==16+24*count+2*size)throw Error('Invalid athlete ranges');
  const packed=new Int16Array(data,16,12*count),indices=new Uint16Array(data,16+24*count,size);
  const vertices=new Float32Array(packed.length);
  let suit=false,portrait=false;
  for(let i=0;i<packed.length;i+=12){
    const tag=packed[i+11];
    if(tag===12)suit=true;
    if(tag===13)portrait=true;
    if((tag===12&&packed[i+10]!==id*30000)||(tag===13&&packed[i+6]!==id*4096)||
      !materials.has(tag))throw Error('Invalid athlete material');
    for(let k=0;k<12;k++){
      const scale=k<3?128:k<6?30000:k===11?1:tag===12&&k<10?128:k<9?4096:30000;
      vertices[i+k]=packed[i+k]/scale;
    }
    if(vertices[i+6]<-2)throw Error('Invalid palette index');
  }
  if(!suit||!portrait)throw Error('Incomplete athlete');
  for(let i=0;i<size;i++)if(indices[i]>=count)throw Error('Invalid athlete index');
  return {vertices,indices,opticsCount};
}

// Follow the ponytail in profile without losing the nose on the other side.
export function athleteLens(id:0|1,portrait:boolean,yaw:number,aspect:number){
  const side=id&&portrait?Math.sin(yaw):0;
  const height=portrait?Math.max(52,(46+8*Math.abs(side))/aspect):Math.max(id?189:198,82/aspect);
  // Keep the crown near the upper edge even on a tall portrait canvas.
  const y=portrait?(id?155:165)-Math.min(12,(height-52)*.43):(id?86:91);
  return {x:-5*side,y,height,width:height*aspect,distance:portrait?160:508};
}
