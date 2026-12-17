// RCB2. The fully clothed model is local. No account data, images or
// network URLs in the file. The visor occupies the first triangle range.
export function comicModel(data:ArrayBuffer,id:0|1){
  if(data.byteLength<16)throw Error('Missing athlete');
  const view=new DataView(data);
  const n=view.getUint32(4,true),count=view.getUint32(8,true),visor=view.getUint32(12,true);
  const start=16+14*n;
  if(view.getUint32(0)!==0x52434232||!n||n>100000||!count||count>550000||count%3||
     !visor||visor%3||visor>=count||data.byteLength<start+count||data.byteLength>start+3*count)
    throw Error('Invalid athlete ranges');
  const bytes=new Uint8Array(data);
  let hash=2166136261;
  for(let i=0;i<bytes.length;i++)hash=Math.imul(hash^bytes[i],16777619);
  // Detect stale files, including accidental model swaps. This is not a signature.
  if((hash>>>0)!==(id?0x651ddc7c:0x3ed905e0))throw Error('Unexpected athlete revision');
  const indices=new Uint32Array(count);
  let cursor=start,index=0;
  for(let i=0;i<count;i++){
    let value=0,shift=0;
    for(;;){
      if(cursor>=bytes.length||shift>=21)throw Error('Invalid athlete index');
      const b=bytes[cursor++];
      value|=(b&127)<<shift;
      if(b<128)break;
      shift+=7;
    }
    index+=(value>>>1)^-(value&1);
    if(index<0||index>=n)throw Error('Invalid athlete triangle');
    indices[i]=index;
  }
  if(cursor!==bytes.length)throw Error('Trailing athlete data');
  return {vertices:bytes.subarray(16,start),indices,visor};
}

export function comicLens(id:0|1,portrait:boolean,aspect:number){
  const height=portrait?Math.max(.565,.424/aspect):Math.max(1.955,.803/aspect);
  const y=portrait?(id?1.509:1.52)-Math.min(.11,(height-.565)*.39):.864;
  return {height,y,depth:portrait?.04:0,distance:portrait?1.32:5.1};
}
