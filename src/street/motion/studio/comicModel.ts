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
  if((hash>>>0)!==(id?0xfb9247b9:0x4e11f85c))throw Error('Unexpected athlete revision');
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
  // The exporter puts Zoe’s hoops (tag 8) immediately after the visor.
  // Resolve the two cut points once, before either studio or replay draws.
  let bare=visor;
  while(bare<count&&bytes[16+14*indices[bare]+12]===8)bare+=3;
  function firstIndex(withoutVisor:boolean,accessory?:number){
    if(accessory===1)return bare;
    return withoutVisor?visor:0;
  }
  return {vertices:bytes.subarray(16,start),indices,visor,firstIndex};
}

export function comicLens(id:0|1,portrait:boolean,aspect:number){
  const height=portrait?Math.max(.565,.424/aspect):Math.max(1.955,.803/aspect);
  const y=portrait?(id?1.509:1.52)-Math.min(.11,(height-.565)*.39):.864;
  return {height,y,depth:portrait?.04:0,distance:portrait?1.32:5.1};
}

// The face inspector leaves space for both side rails and the visor toggle.
// Only live comparisons use this crop. Keep the saved portraits unchanged.
export function inspectionLens(id:0|1,aspect:number){
  const height=Math.max(.48,.34/aspect);
  return {height,y:(id?1.514:1.553)-Math.min(.075,(height-.48)*.36),depth:.048,distance:1.43};
}

export type ComicFrame='body'|'portrait'|'head'|'top'|'legs'|'shoes';

export function teamLens(id:0|1,frame:ComicFrame,aspect:number){
  switch(frame){
    case 'body':return comicLens(id,false,aspect);
    case 'portrait':return comicLens(id,true,aspect);
    case 'head':return {height:Math.max(.47,.38/aspect),y:id?1.555:1.565,depth:.045,distance:1.45};
    case 'top':return {height:Math.max(1.02,.92/aspect),y:1.285,depth:.015,distance:2.55};
    case 'legs':return {height:Math.max(1.14,.77/aspect),y:.578,depth:0,distance:2.85};
    case 'shoes':return {height:Math.max(.425,.63/aspect),y:.095,depth:.035,distance:1.5};
  }
}

// Custom eyewear reuses the fitted shield geometry. The original Zoe
// hoops are a separate range. A bare face skips both ranges.
export function hideShield(id:0|1,accessory:number){
  return accessory===1||(accessory===4&&id===1);
}
