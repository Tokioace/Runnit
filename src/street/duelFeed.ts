// The server returns at most one page of offers. Membership of that page is
// independent of whether a previously displayed offer is still available.
export type FeedRow={id:string,status:string,host_user_id:string,challenger_user_id:string|null}
export type Feed={rows:FeedRow[],retired:string[]}

export function createOfferWatch(me:string){
  const limit=500
  // Rotate two pages through a single bounded request. A displaced offer
  // stays tracked even if it is absent from consecutive full responses.
  let watched=new Set<string>()
  let active:string|undefined
  let seen=new Map<string,string>()
  function query(){
    return {watch:active,open:Array.from(watched).slice(0,limit)}
  }
  function apply(feed:Feed,emit:(change:unknown)=>void){
    const channel={schema:'public',table:'duels',streetOffer:true}
    const next=new Map<string,string>()
    const visible=new Set<string>()
    const recheck=new Set<string>()
    let own:string|undefined
    for(const row of feed.rows){
      if(row.host_user_id===me||row.challenger_user_id===me){
        if(row.status==='matched'||row.status==='open')own=row.id
      }else if(row.status==='open')visible.add(row.id)
      const serialized=JSON.stringify(row)
      next.set(row.id,serialized)
      if(seen.get(row.id)!==serialized)emit({...channel,eventType:'UPDATE',new:row})
    }
    const removed=new Set(feed.retired)
    let index=0
    const pending=new Set<string>()
    for(const id of watched){
      const checked=index++<limit
      if(next.has(id))continue
      if(removed.has(id))emit({...channel,eventType:'DELETE',old:{id}})
      else if(checked)recheck.add(id)
      else pending.add(id)
    }
    // Keep requests small even when a whole page changes between polls.
    // Evicted local markers can reappear on a new authoritative snapshot.
    watched=new Set([...pending,...visible,...recheck])
    while(watched.size>2*limit){
      const id=watched.values().next().value!
      watched.delete(id)
      emit({...channel,eventType:'DELETE',old:{id}})
    }
    active=own
    seen=next
  }
  return {query,apply}
}
