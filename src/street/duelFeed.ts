// The regular feed only follows the signed-in runner. Foreign events are
// discovered separately, using the existing nearby or regional projection.
export type FeedRow={id:string,status:string,host_user_id:string,challenger_user_id:string|null}
export type Feed={rows:FeedRow[],retired:string[],offersKey:string}

export function createOfferWatch(me:string){
  const limit=500
  let active:string|undefined
  let seen=new Map<string,string>()
  let key:string|undefined
  let offset=0
  let checked:string[]=[]
  function query(rendered:readonly string[]=[],hosted?:string){
    // Check both local and regional markers without sending coordinates.
    const ids=[...new Set(rendered)]
    if(offset>=ids.length)offset=0
    checked=ids.slice(offset,offset+limit)
    // A rival may have joined and withdrawn between the insert and our
    // first poll. Ask for the confirmed lobby even if no live row was seen.
    return {watch:active??hosted,open:checked}
  }
  function apply(feed:Feed,emit:(change:unknown)=>void){
    const channel={schema:'public',table:'duels'}
    const next=new Map<string,string>()
    let own:string|undefined
    for(const row of feed.rows){
      if(row.host_user_id!==me&&row.challenger_user_id!==me)continue
      if(row.status==='matched'||row.status==='open')own=row.id
      const serialized=JSON.stringify(row)
      next.set(row.id,serialized)
      if(seen.get(row.id)!==serialized)emit({...channel,eventType:'UPDATE',new:row})
    }
    const removed=new Set(feed.retired)
    const retired=checked.filter(id=>!next.has(id)&&removed.has(id))
    const changed=key!==undefined && typeof feed.offersKey==='string' && key!==feed.offersKey
    if(changed||retired.length)emit({streetDiscovery:true,retired})
    key=feed.offersKey
    offset+=checked.length
    active=own
    seen=next
  }
  return {query,apply}
}
