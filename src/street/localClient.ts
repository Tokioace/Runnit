import {createClient} from '@supabase/supabase-js'
import {api,bindSession,StreetError} from './api'

// Reuse PostgREST query serialization for the existing screens. This local
// transport explicitly implements only their sprint and recovery operations.
const local = createClient(location.origin,'isolated-web-preview',{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:async(input,init)=>{
    const u=new URL(String(input))
    if(u.origin!==location.origin || !u.pathname.startsWith('/rest/v1/')) throw Error('Nur lokaler Testdienst')
    const path=u.pathname.slice(9)
    try{
      const payload=await api('sprint',{path,search:u.search,method:init?.method,body:init?.body ? JSON.parse(String(init.body)) : {}},init?.signal)
      const single=new Headers(init?.headers).get('accept')?.includes('object+json')
      if(single && Array.isArray(payload) && payload.length!==1) throw Error('Ergebnis nicht eindeutig')
      return new Response(JSON.stringify(single && Array.isArray(payload)?payload[0]:payload),{status:200})
    }catch(error){
      const status=error instanceof StreetError && error.status>=400 ? error.status : 400
      return new Response(JSON.stringify({message:error.message||String(error),code:String(status)}),{status})
    }
  }}
})
let initial=true
async function getSession(){
  const current=await api('session')
  if(initial){bindSession(current?.id||'');initial=false}
  return {data:{session:current ? {user:{id:current.id,user_metadata:{display_name:current.name}}}:null},error:null}
}
// Owner-filtered polling for the experimental service, single flight and
// visibility scoped. No fabricated WebSocket connectivity signal.
function channel(){
  let callback:(p:unknown)=>void, closed=false, timer:number
  const seen=new Map<string,string>()
  const poll=async()=>{
    try {
      if(!document.hidden){
        const {data}=await local.from('duels').select('*')
        if(!closed && data) for(const row of data){
          const json=JSON.stringify(row)
          if(seen.get(row.id)!==json){
            seen.set(row.id,json)
            callback({schema:'public',table:'duels',eventType:'UPDATE',new:row})
          }
        }
      }
    }finally{if(!closed) timer=window.setTimeout(poll,1500)}
  }
  return {
    on(_event:string,_filter:unknown,cb:typeof callback){callback=cb;return this},
    subscribe(){void poll();return this},
    stop(){closed=true;clearTimeout(timer)}
  }
}
export const supabase = {
  from:local.from.bind(local),rpc:local.rpc.bind(local),channel,
  removeChannel:(ch:ReturnType<typeof channel>)=>ch.stop(),
  auth:{getSession,async getUser(){return {data:{user:(await getSession()).data.session?.user},error:null}},
    onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}}
}
