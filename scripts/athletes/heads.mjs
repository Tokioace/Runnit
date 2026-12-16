// node scripts/athletes/heads.mjs /tmp/runnit-heads
// Preserve the original signed shorts and triangle order. Only the visor-free
// head and upper neck are needed to fit the live Creator's moving skeleton.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {athleteModel} from '../../src/street/motion/studio/athleteModel.ts'

export function extractHead(data,id){
  const {vertices,indices}=athleteModel(data,id)
  const remap=new Map(),faces=[]
  for(let i=0;i<indices.length;i+=3){
    const triangle=indices.subarray(i,i+3)
    if(!triangle.every(j=>vertices[j*12+11]===13&&vertices[j*12+1]>=148-id*10))continue
    for(const j of triangle){
      if(!remap.has(j))remap.set(j,remap.size)
      faces.push(remap.get(j))
    }
  }
  const bytes=Buffer.alloc(16+remap.size*24+faces.length*2)
  bytes.write('RHF1')
  bytes.writeUInt32LE(remap.size,4)
  bytes.writeUInt32LE(faces.length,8)
  const source=Buffer.from(data)
  for(const [j,k] of remap)source.copy(bytes,16+k*24,16+j*24,16+(j+1)*24)
  new Uint16Array(bytes.buffer,16+remap.size*24).set(faces)
  return bytes
}

if(import.meta.main){
  const out=process.argv[2]
  mkdirSync(out,{recursive:true})
  for(const [id,name] of ['zak','zoe'].entries()){
    const file=new URL('../../public/street/athletes/'+name+'.bin',import.meta.url)
    writeFileSync(join(out,name+'-head.bin'),extractHead(new Uint8Array(readFileSync(file)).buffer,id),{flag:'wx'})
  }
}
