import {createClient} from '@supabase/supabase-js'
import {api,readSession,sessionOwner,StreetError} from './api'
import {createOfferWatch,type Feed} from './duelFeed'
import {subscribeVisibleRefresh} from '../lib/visibleRefresh'

// Reuse PostgREST query serialization for the existing screens. This local
// transport explicitly implements only their sprint and recovery operations.
const local = createClient(location.origin,'isolated-web-preview',{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:async(input,init)=>{
    const u=new URL(String(input))
    if(u.origin!==location.origin || !u.pathname.startsWith('/rest/v1/')) throw Error('Nur lokaler Testdienst')
    const path=u.pathname.slice(9)
    try{
      const request={path,search:u.search,method:init?.method,body:init?.body ? JSON.parse(String(init.body)) : {}}
      const send=()=>api('sprint',request,init?.signal)
      // Repeat only the read-only owner check on a temporary outage. A
      // second POST is never safe when the first reply went missing.
      const payload=await send().catch(error=>{
        const checkingHost=path==='duels' && request.method==='GET' &&
          u.searchParams.has('host_user_id') && u.searchParams.get('status')==='in.(open,matched)'
        if(!checkingHost || init?.signal?.aborted || !(error instanceof StreetError) ||
          ![502,503,504].includes(error.status))throw error
        return send()
      })
      const single=new Headers(init?.headers).get('accept')?.includes('object+json')
      if(single && Array.isArray(payload) && payload.length!==1) throw Error('Ergebnis nicht eindeutig')
      return new Response(JSON.stringify(single && Array.isArray(payload)?payload[0]:payload),{status:200})
    }catch(error){
      const status=error instanceof StreetError && error.status>=400 && error.status<=599 ? error.status : 400
      // Only a public API error can contain a recovery instruction. Never
      // serialize arbitrary exceptions from the adapter or response parser.
      const message=error instanceof StreetError ? error.publicMessage : 'Anfrage konnte nicht verarbeitet werden.'
      return new Response(JSON.stringify({message,code:String(status)}),{status})
    }
  }}
})
async function getSession(){
  const current=await readSession()
  return {data:{session:current ? {user:{id:current.id,user_metadata:{display_name:current.name}}}:null},error:null}
}
// This preview has no WebSocket connection. Only follow the active race
// through its last transition. Never replay historical results on mounting.
function channel(){
  const me=sessionOwner()
  let markers:()=>readonly string[]=()=>[]
  let hosted:()=>string|undefined=()=>undefined
  let callback:(p:unknown)=>void
  let closed=false,away=false,timer:number|undefined
  let request:AbortController|undefined
  const offers=createOfferWatch(me??'')
  let unsubscribe:()=>void
  const visible=()=>!closed&&!away&&!!me&&sessionOwner()===me&&document.visibilityState==='visible'&&navigator.onLine
  const suspend=()=>{
    window.clearTimeout(timer)
    request?.abort()
    request=undefined
  }
  const poll=async()=>{
    if(!visible()||request)return
    window.clearTimeout(timer)
    const controller=request=new AbortController()
    try {
      const feed=await api<Feed>('sprint',{method:'POST',path:'rpc/street_duel_feed',body:offers.query(markers(),hosted())},controller.signal)
      if(!visible()||controller.signal.aborted)return
      offers.apply(feed,callback)
    }catch(error){
      // A failed read is not proof of a withdrawal. The independent map
      // recovery path remains authoritative for missed match transitions.
      if(!controller.signal.aborted&&!(error instanceof StreetError))throw error
    }finally{
      if(request===controller){
        request=undefined
        if(visible())timer=window.setTimeout(poll,1500)
      }
    }
  }
  const resume=()=>{void poll()}
  const hide=()=>{away=true;suspend()}
  const restore=()=>{if(away){away=false;resume()}}
  const change=()=>{if(document.visibilityState!=='visible')suspend()}
  return {
    watchMarkers(get:typeof markers,own:typeof hosted){markers=get;hosted=own},
    on(_event:string,_filter:unknown,cb:typeof callback){callback=cb;return this},
    subscribe(){
      unsubscribe=subscribeVisibleRefresh(resume,window,document)
      window.addEventListener('offline',suspend)
      window.addEventListener('pagehide',hide)
      window.addEventListener('pageshow',restore)
      document.addEventListener('visibilitychange',change)
      resume()
      return this
    },
    stop(){
      closed=true
      suspend()
      unsubscribe?.()
      window.removeEventListener('offline',suspend)
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',restore)
      document.removeEventListener('visibilitychange',change)
    }
  }
}
// The isolated, browser-only client has no native startup dependency.
export const ensureAccountClient = async () => true
export const supabase = {
  from:local.from.bind(local),rpc:local.rpc.bind(local),channel,
  removeChannel:(ch:ReturnType<typeof channel>)=>ch.stop(),
  auth:{getSession,async getUser(){return {data:{user:(await getSession()).data.session?.user},error:null}},
    onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}}
}

// The isolated demo has no account-management endpoint. Never fall back
// to the application client for profile or password changes.
export const accountAuthTransport = {
  async run(): Promise<never> { throw new Error('Account updates unavailable in this demo'); }
}
