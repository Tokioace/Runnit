import {comicModel} from './comicModel.ts';

type Body=0|1;
type Bind=(vertices:Uint8Array,id:Body)=>Uint8Array;
type Mesh=ReturnType<typeof comicModel> & {bindings?:Uint8Array};
type Pending={controller:AbortController; readers:number; data:Promise<Mesh|undefined>};

// One map per expanded race, shared by its two lanes. Never retain a
// completed mesh, GL state, runner settings or a failed request in it.
export type PairAssets=Map<Body,Pending>;

async function load(id:Body,signal:AbortSignal,bind?:Bind){
  const response=await fetch('/street/athletes/'+(id?'zoe':'zak')+'-comic.bin',{signal});
  if(!response.ok||signal.aborted)return;
  const bytes=await response.arrayBuffer();
  if(signal.aborted)return;
  const model=comicModel(bytes,id);
  return {...model,bindings:bind?.(model.vertices,id)};
}

export async function athleteSource(id:Body,signal:AbortSignal,bind?:Bind,pair?:PairAssets){
  if(signal.aborted)return;
  if(!pair||!bind)return load(id,signal,bind);
  let pending=pair.get(id);
  if(!pending){
    const controller=new AbortController();
    const data=load(id,controller.signal,bind).finally(()=>{
      if(pair.get(id)?.controller===controller)pair.delete(id);
    });
    pending={controller,data,readers:0};
    pair.set(id,pending);
  }
  const task=pending;
  task.readers++;
  // Loss of one context must not cancel the other lane. A rapid
  // re-open must also be able to start before an old fetch settles.
  return new Promise<Mesh|undefined>((resolve,reject)=>{
    const cancel=()=>{
      if(--task.readers===0&&pair.get(id)===task){
        pair.delete(id);
        task.controller.abort();
      }
      resolve(undefined);
    };
    signal.addEventListener('abort',cancel,{once:true});
    task.data.then(mesh=>{
      signal.removeEventListener('abort',cancel);
      resolve(signal.aborted?undefined:mesh);
    },error=>{
      signal.removeEventListener('abort',cancel);
      reject(error);
    });
  });
}
