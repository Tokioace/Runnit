import {createHash,randomUUID} from 'node:crypto'
import {parseGeographyPoint} from '../src/lib/duelLocation.ts'
import {meters} from '../src/street/geometry.ts'
import {PRIVATE_START_WINDOW_MS} from '../src/street/privatePlan.ts'

import {isSprintDistance as sprint, SPRINT_DISTANCES} from '../src/lib/sprintDistance.ts'
import {MAX_LIVE_FIX_AGE_MS} from '../src/lib/sprintGps.ts'
import {indexedTrace} from './social.mjs'
const time = (ms,d)=>Number.isSafeInteger(ms) && ms>0 && ms<14400000 && ms*0.012>=d
// The general history predicate also accepts two-point legacy traces. A
// Street duel receipt requires the same continuous trace as the initial save.
const candidateTrace=`CASE WHEN ${indexedTrace} THEN points END`
function completeTrace(points,ms,distance){
  return Array.isArray(points) && points.length>=3 && points.length<=4000 &&
    points[0]?.ms===0 && points[0].m===0 && points.at(-1)?.ms===ms && points.at(-1).m===distance &&
    points.every((p,i)=>Number.isInteger(p?.ms) && Number.isFinite(p.m) && p.m>=0 && p.m<=distance &&
      (i===0 || (p.ms>points[i-1].ms && p.ms-points[i-1].ms<=MAX_LIVE_FIX_AGE_MS)))
}
function storedTrace(trace,ms,distance){
  return typeof trace==='string' && time(ms,distance) && completeTrace(JSON.parse(trace),ms,distance)
}
const iso=ms=>new Date(ms).toISOString()
const reject=()=>{throw Error('Aktion nicht zulässig oder veraltet')}
const metric=(x,max)=>Number.isFinite(x) && x>=0 && x<=max?x:null
// Only narrow the SQLite candidate set for predicates also understood by
// filter(). It remains authoritative for combinations, order and limits.
function values(value){
  if(value?.startsWith('eq.'))return [value.slice(3)]
  if(value?.startsWith('in.('))return value.slice(4,-1).split(',')
}
const live=status=>status==='open'||status==='matched'
// The wide view is the sole cross-account read of the duels table. Do not
// permit filtering its anonymous pins by host or other unprojected fields.
function regionalPins(query){
  return query.get('status')==='eq.open' &&
    query.get('select')?.replaceAll(' ','')==='id,location,expires_at' &&
    [...query.keys()].every(key=>['select','status','expires_at','limit'].includes(key))
}
function filter(rows, query) {
  for(const [key,value] of query){
    if(['select','order','limit'].includes(key)) continue
    if(key==='or'){
      const choices=value.replace(/[()]/g,'').split(',')
      rows=rows.filter(r=>choices.some(c=>{const [col,op,id]=c.split('.'); return op==='eq' && r[col]===id}))
    } else if(value.startsWith('eq.')) rows=rows.filter(r=>String(r[key])===value.slice(3))
    else if(value.startsWith('in.(')) rows=rows.filter(r=>value.slice(4,-1).split(',').includes(String(r[key])))
    else if(value==='is.null') rows=rows.filter(r=>r[key]==null)
    else if(value.startsWith('gt.')) rows=rows.filter(r=>r[key]>value.slice(3))
    else reject()
  }
  return rows.slice(0,Math.max(0,Math.min(500,Number(query.get('limit')??500))))
}
// Only a directly agreed slot can authorize the private map pin. The
// recipient comes from the room and their vote, never from a URL alone.
function reservation(db,user,plan,distance,now){
  if(!Number.isSafeInteger(plan?.post)||typeof plan.room!=='string'||
    !Number.isSafeInteger(plan.slot)||Math.abs(plan.slot-now)>=PRIVATE_START_WINDOW_MS)reject()
  const row=db.prepare(`SELECT p.body,b.user AS peer,v.choice,h.choice AS hostChoice
    FROM sr_posts p JOIN sr_rooms r ON r.id=p.room AND r.pair IS NOT NULL
    JOIN sr_members a ON a.room=r.id AND a.user=p.author AND a.joined IS NOT NULL
    JOIN sr_members b ON b.room=r.id AND b.user<>a.user AND b.joined IS NOT NULL
    JOIN sr_votes v ON v.post=p.id AND v.user=b.user
    LEFT JOIN sr_votes h ON h.post=p.id AND h.user=a.user
    WHERE p.id=? AND p.room=? AND p.author=? AND p.kind='plan' AND p.cancelled=0
    AND NOT EXISTS(SELECT 1 FROM sr_blocks WHERE (actor=a.user AND target=b.user)
      OR (actor=b.user AND target=a.user))`).get(plan.post,plan.room,user)
  if(!row||row.peer!==plan.peer||row.choice<0||row.hostChoice!==null&&row.hostChoice!==row.choice)reject()
  const body=JSON.parse(row.body)
  if(body.mode!=='duel'||body.distance!==distance||body.times[row.choice]!==plan.slot)reject()
  return {room:plan.room,post:plan.post,slot:plan.slot,peer:row.peer}
}

export function sprintRequest(db,user,{path,search='',method='GET',body={}}){
  if(!user) reject()
  const now=Date.now(), q=new URLSearchParams(search)
  const all=(s,...args)=>db.prepare(s).all(...args)
  const run=(s,...args)=>db.prepare(s).run(...args)
  const read=method==='GET'
  if(path==='rpc/duel_server_clock') return now
  if(path==='rpc/get_top_ghost_runs') return [] // No imported public legacy sessions
  if(path==='ghost_run_sessions'){
    if(read) return filter(all('SELECT payload FROM ghosts WHERE owner=? ORDER BY rowid DESC',user).map(r=>JSON.parse(r.payload)).filter(g=>sprint(g.target_distance_m)),q)
    const b=body
    if(method!=='POST'||b.user_id!==user || !sprint(b.target_distance_m) || typeof b.id!=='string' ||
      (b.run_state==='finished' ? !time(b.elapsed_ms,b.target_distance_m) : b.run_state!=='stopped'||b.elapsed_ms!==null)) reject()
    run('INSERT INTO ghosts VALUES(?,?,?)',b.id,user,JSON.stringify({...b,created_at:iso(now)}))
    return null
  }
  const store=d=>{
    if(d.status!=='open')delete d.invitation
    run('INSERT OR REPLACE INTO matches VALUES(?,?)',d.id,JSON.stringify(d))
    return d
  }
  const feed=path==='rpc/street_duel_feed'
  if(feed){
    const validId=id=>typeof id==='string'&&id.length>0&&id.length<=128
    if(method!=='POST'||!Array.isArray(body?.open)||body.open.length>500||
        !body.open.every(validId)||(body.watch!==undefined&&!validId(body.watch)))reject()
  }
  // Always sweep ALL live rows, even for an ID lookup. Keep the pre-sweep
  // rowid order: replacing a row during expiry changes its rowid.
  const activeRows=`SELECT rowid,payload FROM matches WHERE json_extract(payload,'$.status') IN ('open','matched')`
  let history=[]
  if(path==='duels' && (read||method==='PATCH') && !values(q.get('status'))?.every(live)){
    history=values(q.get('id')) // undefined = legacy unrestricted read of own history
  }else if(feed && body.watch){
    history=[body.watch]
  }else if(path==='rpc/get_duel_results'||path==='rpc/submit_duel_result'){
    history=[body.p_duel_id||body.duel_id]
  }
  // UNION handles a watched ID that is still active, without sweeping it twice.
  const rows=history?.length===0 ? all(activeRows+' ORDER BY rowid DESC') :
    all(`${activeRows} UNION SELECT rowid,payload FROM matches
      WHERE ${history?'id IN (SELECT value FROM json_each(?)) AND ':''}
        ? IN (json_extract(payload,'$.host_user_id'),json_extract(payload,'$.challenger_user_id'))
      ORDER BY rowid DESC`,...(history?[JSON.stringify(history)]:[]),user)
  const allMatches=rows.map(r=>JSON.parse(r.payload)).filter(d=>sprint(d.target_distance_m))
  const own=d=>[d.host_user_id,d.challenger_user_id].includes(user)
  for(const d of allMatches){
    if(d.status==='open' && Date.parse(d.expires_at)<=now) store(Object.assign(d,{status:'expired',location:null}))
    if(d.status==='matched' && Date.parse(d.start_at||d.created_at)+14400000<=now) store(Object.assign(d,{status:'abandoned',location:null}))
  }
  const active=()=>allMatches.some(d=>own(d) && live(d.status))
  const blocked=new Set(all('SELECT actor,target FROM sr_blocks WHERE actor=? OR target=?',user,user)
    .map(r=>r.actor===user?r.target:r.actor))
  const visible=allMatches.filter(d=>own(d)||(d.status==='open'&&(!d.invitation||d.invitation.peer===user)&&!blocked.has(d.host_user_id)))
  if(feed){
    const retired=new Set(body.open), mine=[], offers=[]
    let terminal
    for(const d of visible){
      if(own(d)){
        if(live(d.status))mine.push(d)
        else if(d.id===body.watch)terminal=d
        else continue
      }else offers.push(d.id)
      // Check the whole visible set, not just the first 500. Never distinguish
      // a blocked, joined or withdrawn offer from a nonexistent ID.
      retired.delete(d.id)
    }
    // Signal a changed set without sending foreign locations, runner IDs
    // or a new list of event IDs. Nearby discovery owns the 5 km lookup.
    const offersKey=createHash('sha256').update(JSON.stringify(offers.sort())).digest('hex')
    const page=mine.slice(0,500)
    if(terminal)page.push(terminal)
    return {rows:page,retired:[...retired],offersKey}
  }
  if(path==='users' && read) {
    // Limit map lookup to explicit participants. No global user-directory endpoint.
    const requested=values(q.get('id'))
    if(!requested)return []
    const ids=new Set([user])
    for(const d of visible){
      ids.add(d.host_user_id)
      if(own(d))ids.add(d.challenger_user_id)
    }
    // Historical opponents remain eligible. Only consult the archive when
    // the live rows cannot answer this lookup; never return its payloads.
    const missing=requested.filter(id=>!ids.has(id)&&!blocked.has(id))
    if(missing.length){
      const past=all(`SELECT DISTINCT CASE WHEN json_extract(payload,'$.host_user_id')=?
        THEN json_extract(payload,'$.challenger_user_id') ELSE json_extract(payload,'$.host_user_id') END AS peer
        FROM matches WHERE ? IN (json_extract(payload,'$.host_user_id'),json_extract(payload,'$.challenger_user_id'))
        AND json_extract(payload,'$.target_distance_m') IN (${SPRINT_DISTANCES.join(',')})
        AND peer IN (SELECT value FROM json_each(?))`,user,user,JSON.stringify(missing))
      for(const row of past)ids.add(row.peer)
    }
    const allowed=requested.filter(id=>id&&ids.has(id)&&!blocked.has(id))
    return filter(all(`SELECT id,name AS username FROM users
      WHERE id IN (SELECT value FROM json_each(?)) ORDER BY rowid`,JSON.stringify(allowed)),q)
  }
  const privateOffer=path==='rpc/street_private_duel'
  if(privateOffer||path==='duels'){
    // A malformed invitation must never fall back to an open event.
    if(privateOffer?method!=='POST':Object.hasOwn(body,'plan'))reject()
    if(read){
      if(regionalPins(q))return filter(visible,q).map(({id,location,expires_at})=>({id,location,expires_at}))
      return filter(visible.filter(own),q)
    }
    if(method==='POST' && body.host_user_id===user && sprint(body.target_distance_m) && parseGeographyPoint(body.location) && !active()){
      const invitation=privateOffer?reservation(db,user,body.plan,body.target_distance_m,now):null
      const end=invitation?Math.min(now,invitation.slot):now
      const created=store({id:randomUUID(),host_user_id:user,challenger_user_id:null,host_ready:false,challenger_ready:false,
        status:'open',location:body.location,created_at:iso(now),expires_at:iso(end+3600000),target_distance_m:body.target_distance_m,
        start_at:null,...(invitation?{invitation}:{})})
      return privateOffer?created:[created]
    }
    const match=filter(visible,q)
    if(method==='PATCH' && q.has('id') && match.length===1 && match[0].host_user_id===user && match[0].status==='open' && body.status==='cancelled')
      return [store({...match[0],status:'cancelled',location:null})]
    reject()
  }
  if(path==='rpc/get_duels_nearby'){
    if(!Number.isFinite(body.lat)||!Number.isFinite(body.lng)||Math.abs(body.lat)>90||Math.abs(body.lng)>180)reject()
    return visible.filter(d=>{
      if(d.status!=='open') return false
      const p=parseGeographyPoint(d.location)
      return p && meters([p.lng,p.lat],[body.lng,body.lat])<=5000
    })
  }
  const d=visible.find(d=>d.id===(body.p_duel_id||body.duel_id))
  if(!d) reject()
  if(path==='rpc/join_duel' && d.status==='open' && !own(d) && !active()){
    if(d.invitation)reservation(db,d.host_user_id,d.invitation,d.target_distance_m,now)
    return store({...d,status:'matched',challenger_user_id:user,location:null})
  }
  if(!own(d)) reject()
  if(path==='rpc/get_duel_results'){
    // Never load another participant's samples or send either trace to the client.
    return all(`SELECT user_id,ms AS time_ms,steps AS steps_count,accel AS max_accel_mps2,
      speed AS max_speed_mps,distance AS distance_m,eligible,name AS username,
      CASE WHEN user_id=? AND mode='duel' AND route_id IS NULL THEN ${candidateTrace} END AS trace
      FROM runs JOIN users ON user_id=users.id WHERE duel_id=?`,user,d.id).map(({trace,...result})=>{
        if(result.user_id===user)result.trace_complete=result.distance_m===d.target_distance_m &&
          storedTrace(trace,result.time_ms,result.distance_m)
        return result
      })
  }
  const results=()=>all('SELECT user_id FROM runs JOIN users ON user_id=users.id WHERE duel_id=?',d.id)
  if(path==='rpc/submit_duel_result' && results().some(r=>r.user_id===user)) return null
  if(d.status!=='matched') reject()
  if(path==='rpc/abort_duel') return store({...d,status:'abandoned'})
  if(path==='rpc/ready_for_duel'){
    d[d.host_user_id===user?'host_ready':'challenger_ready']=true
    if(d.host_ready && d.challenger_ready && !d.start_at) d.start_at=iso(now+10000)
    return store(d)
  }
  if(path==='rpc/submit_duel_result' && d.start_at && time(body.p_time_ms,d.target_distance_m) && now>=Date.parse(d.start_at)+body.p_time_ms-250){
    run("INSERT INTO runs(id,user_id,duel_id,distance,ms,speed,accel,steps,created,mode,eligible) VALUES(?,?,?,?,?,?,?,?,?,'duel',0)",
      randomUUID(),user,d.id,d.target_distance_m,body.p_time_ms,metric(body.p_max_speed_mps,12),metric(body.p_max_accel_mps2,60),metric(body.p_steps_count,10000),now)
    if(results().length===2){
      store({...d,status:'completed'})
    }
    return null
  }
  reject()
}

// Attach relative progress to the authenticated owner's already saved session.
// No independent arbitrary result insert, no duplicate rewards.
export function attachRun(db,user,b){
  if(!sprint(b.distance))reject()
  const points=Array.isArray(b.points) ? b.points.map(p=>({ms:p.ms,m:p.m})) : []
  if(points.length>4000 || points.some((p,i)=>![p.ms,p.m].every(Number.isFinite)||p.ms<0||p.m<0||p.m>b.distance+1||
    p.ms>b.ms+3000 || (i && p.ms<points[i-1].ms))) reject()
  const complete=completeTrace(points,b.ms,b.distance)
  const trace=JSON.stringify(complete?points:[])
  if(b.duelId) {
    // Both rows are bound to this match. The owner can attach before the
    // other runner finishes; the peer's evidence is used only for eligibility.
    const pair=db.prepare(`SELECT user_id,ms,distance,${candidateTrace} AS trace,
      json_extract(payload,'$.status') AS status FROM runs JOIN matches ON matches.id=duel_id
      WHERE duel_id=? AND mode='duel' AND route_id IS NULL AND json_extract(payload,'$.id')=duel_id
        AND distance=json_extract(payload,'$.target_distance_m')
        AND user_id IN (json_extract(payload,'$.host_user_id'),json_extract(payload,'$.challenger_user_id'))`).all(b.duelId)
    const own=pair.find(r=>r.user_id===user)
    if(!own || own.ms!==b.ms || own.distance!==b.distance || !time(own.ms,own.distance)) reject()
    // A retry can follow a lost reply. Only acknowledge the stored evidence,
    // even if the request contains a different trace or the row is damaged.
    const stored=storedTrace(own.trace,own.ms,own.distance) || (complete &&
      db.prepare('UPDATE runs SET points=? WHERE user_id=? AND duel_id=? AND points IS NULL').run(trace,user,b.duelId).changes===1)
    const peer=pair.find(r=>r.user_id!==user)
    if(complete && stored && own.status==='completed' && peer && storedTrace(peer.trace,peer.ms,peer.distance)){
      // Eligibility is for the isolated opt-in beta only. No sensor attestation.
      db.prepare('UPDATE runs SET eligible=1 WHERE duel_id=? AND (SELECT COUNT(*) FROM runs WHERE duel_id=?)=2')
        .run(b.duelId,b.duelId)
    }
    return {ok:true,complete:stored}
  } else {
    const row=db.prepare('SELECT payload FROM ghosts WHERE id=? AND owner=?').get(b.id,user)
    if(!row) reject()
    const g=JSON.parse(row.payload)
    if(g.run_state!=='finished' || g.elapsed_ms!==b.ms || g.target_distance_m!==b.distance) reject()
    const mode=b.mode==='ghost'?'ghost':'solo'
    const inserted=db.prepare('INSERT INTO runs(id,user_id,distance,ms,speed,accel,steps,created,mode,points,eligible) VALUES(?,?,?,?,?,?,?,?,?,?,0) ON CONFLICT(id) DO NOTHING')
      .run(g.id,user,g.target_distance_m,g.elapsed_ms,metric(g.max_speed_mps,12),metric(g.max_accel_mps2,60),metric(g.steps_count,10000),Date.parse(g.created_at),mode,trace)
    if(!inserted.changes){
      // A retry only confirms what the first request actually stored. An
      // unrelated row with the same ID cannot acknowledge this sprint.
      const saved=db.prepare(`SELECT ${candidateTrace} AS trace FROM runs WHERE id=? AND user_id=?
        AND distance=? AND ms=? AND mode=? AND route_id IS NULL AND duel_id IS NULL`)
        .get(g.id,user,b.distance,b.ms,mode)
      if(!saved)reject()
      return {ok:true,complete:storedTrace(saved.trace,b.ms,b.distance)}
    }
  }
  return {ok:true,complete}
}
