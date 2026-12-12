import {randomUUID} from 'node:crypto'
import {parseGeographyPoint} from '../src/lib/duelLocation.ts'
import {meters} from '../src/street/geometry.ts'

const sprint = d=>[50,60,100].includes(d)
const time = (ms,d)=>Number.isSafeInteger(ms) && ms>0 && ms<14400000 && ms*0.012>=d
const iso=ms=>new Date(ms).toISOString()
const reject=()=>{throw Error('Aktion nicht zulässig oder veraltet')}
const metric=(x,max)=>Number.isFinite(x) && x>=0 && x<=max?x:null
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
export function sprintRequest(db,user,{path,search='',method='GET',body={}}){
  if(!user) reject()
  const now=Date.now(), q=new URLSearchParams(search)
  const one=(s,...args)=>db.prepare(s).get(...args)
  const all=(s,...args)=>db.prepare(s).all(...args)
  const run=(s,...args)=>db.prepare(s).run(...args)
  const read=method==='GET'
  if(path==='rpc/duel_server_clock') return now
  if(path==='users' && read) return filter(all('SELECT id,name AS username FROM users'),q)
  if(path==='rpc/get_top_ghost_runs') return [] // No imported public legacy sessions
  if(path==='ghost_run_sessions'){
    if(read) return filter(all('SELECT payload FROM ghosts WHERE owner=? ORDER BY rowid DESC',user).map(r=>JSON.parse(r.payload)),q)
    const b=body
    if(method!=='POST'||b.user_id!==user || !sprint(b.target_distance_m) || typeof b.id!=='string' ||
      (b.run_state==='finished' ? !time(b.elapsed_ms,b.target_distance_m) : b.run_state!=='stopped'||b.elapsed_ms!==null)) reject()
    run('INSERT INTO ghosts VALUES(?,?,?)',b.id,user,JSON.stringify({...b,created_at:iso(now)}))
    return null
  }
  const store=d=>{
    run('INSERT OR REPLACE INTO matches VALUES(?,?)',d.id,JSON.stringify(d))
    return d
  }
  const allMatches=all('SELECT payload FROM matches ORDER BY rowid DESC').map(r=>JSON.parse(r.payload))
  const own=d=>[d.host_user_id,d.challenger_user_id].includes(user)
  for(const d of allMatches){
    if(d.status==='open' && Date.parse(d.expires_at)<=now) store({...Object.assign(d,{status:'expired'}),location:null})
    if(d.status==='matched' && Date.parse(d.start_at||d.created_at)+14400000<=now) store(Object.assign(d,{status:'abandoned',location:null}))
  }
  const active=()=>allMatches.some(d=>own(d) && ['open','matched'].includes(d.status))
  const visible=allMatches.filter(d=>own(d)||d.status==='open')
  if(path==='duels'){
    if(read) return filter(visible,q)
    if(method==='POST' && body.host_user_id===user && sprint(body.target_distance_m) && parseGeographyPoint(body.location) && !active()){
      return [store({id:randomUUID(),host_user_id:user,challenger_user_id:null,host_ready:false,challenger_ready:false,
        status:'open',location:body.location,created_at:iso(now),expires_at:iso(now+3600000),target_distance_m:body.target_distance_m,start_at:null})]
    }
    const match=filter(visible,q)
    if(method==='PATCH' && q.has('id') && match.length===1 && match[0].host_user_id===user && match[0].status==='open' && body.status==='cancelled')
      return [store({...match[0],status:'cancelled',location:null})]
    reject()
  }
  if(path==='rpc/get_duels_nearby'){
    return visible.filter(d=>{
      if(d.status!=='open') return false
      const p=parseGeographyPoint(d.location)
      return p && meters([p.lng,p.lat],[body.lng,body.lat])<=5000
    })
  }
  const d=visible.find(d=>d.id===(body.p_duel_id||body.duel_id))
  if(!d) reject()
  if(path==='rpc/join_duel' && d.status==='open' && !own(d) && !active())
    return store({...d,status:'matched',challenger_user_id:user,location:null})
  if(!own(d)) reject()
  const results=()=>all('SELECT user_id,ms AS time_ms,steps AS steps_count,accel AS max_accel_mps2,speed AS max_speed_mps FROM runs WHERE duel_id=?',d.id)
  if(path==='rpc/get_duel_results') return results()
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
      run('UPDATE runs SET eligible=1 WHERE duel_id=?',d.id)
    }
    return null
  }
  reject()
}

// Attach relative progress to the authenticated owner's already saved session.
// No independent arbitrary result insert, no duplicate rewards.
export function attachRun(db,user,b){
  const points=Array.isArray(b.points) ? b.points.map(p=>({ms:p.ms,m:p.m})) : []
  if(points.length>4000 || points.some((p,i)=>![p.ms,p.m].every(Number.isFinite)||p.ms<0||p.m<0||p.m>b.distance+1||
    p.ms>b.ms+3000 || (i && p.ms<points[i-1].ms))) reject()
  const trace=JSON.stringify(points)
  if(b.duelId) {
    db.prepare('UPDATE runs SET points=? WHERE user_id=? AND duel_id=? AND points IS NULL').run(trace,user,b.duelId)
  } else {
    const row=db.prepare('SELECT payload FROM ghosts WHERE id=? AND owner=?').get(b.id,user)
    if(!row) reject()
    const g=JSON.parse(row.payload)
    if(g.run_state!=='finished' || g.elapsed_ms!==b.ms || g.target_distance_m!==b.distance) reject()
    db.prepare('INSERT OR IGNORE INTO runs(id,user_id,distance,ms,speed,accel,steps,created,mode,points,eligible) VALUES(?,?,?,?,?,?,?,?,?,?,0)')
      .run(g.id,user,g.target_distance_m,g.elapsed_ms,metric(g.max_speed_mps,12),metric(g.max_accel_mps2,60),metric(g.steps_count,10000),Date.parse(g.created_at),b.mode==='ghost'?'ghost':'solo',trace)
  }
  return {ok:true}
}
