import {isLobbyTicket, confirmRouteFinish} from './routeLobby.mjs'
import {randomUUID} from 'node:crypto'
import {validPoint,lengthOf,routeTracker,meters} from '../src/street/geometry.ts'

export function routes(db, user, action, data) {
  const get=id=>db.prepare('SELECT * FROM routes WHERE id=? AND (owner=? OR public=1)').get(id,user)
  if(action==='routes.save'){
    const {name,points,parent}=data
    if(!user || typeof name!=='string' || !name.trim() || name.length>64 || !Array.isArray(points) ||
      points.length<2 || points.length>256 || !points.every(validPoint) ||
      points.some((p,i)=>i && meters(points[i-1],p)<2)) throw Error('Name und eindeutige Wegpunkte erforderlich')
    const distance=lengthOf(points)
    if(distance<50 || distance>50000) throw Error('Streckenlänge 50 m bis 50 km')
    if(parent && get(parent)?.owner!==user) throw Error('Keine eigene Version')
    const id=randomUUID()
    db.prepare('INSERT INTO routes VALUES(?,?,?,?,?,?,?)').run(id,user,name.trim(),Number(data.public===true),distance,JSON.stringify(points),parent||null)
    return {id}
  }
  if(action==='routes.list') return db.prepare('SELECT id,name,public,meters,owner=? AS mine,points FROM routes WHERE owner=? OR public=1 ORDER BY rowid DESC LIMIT 200').all(user,user)
  const route=get(data.id)
  if(!route) throw Error('Strecke nicht verfügbar')
  const path=JSON.parse(route.points)
  if(action==='routes.finish'){
    if(!user || !Array.isArray(data.fixes) || data.fixes.length>15000) throw Error('Aufzeichnung fehlt')
    const update=routeTracker(path)
    let end
    for(const fix of data.fixes) end=update(fix)
    if(!end?.finished || data.fixes.length<4) throw Error('Kein eindeutiges Ziel')
    const ms=data.fixes.at(-1).ms
    const ticket=db.prepare('SELECT * FROM starts WHERE id=? AND owner=? AND route=?').get(data.ticket,user,route.id)
    if(!ticket || Date.now()-ticket.created<ms || Date.now()-ticket.created>ms+60000) throw Error('Startzeit nicht bestätigt')
    if(isLobbyTicket(db,ticket.id)!==Boolean(data.lobby)) throw Error('Duell fehlt oder ungültig')
    db.exec('SAVEPOINT route_finish')
    try{
      // Store only elapsed progress, never GPS observations. Public board requires per-run opt-in.
      db.prepare("INSERT INTO runs(id,user_id,route_id,distance,ms,mode,created,points,eligible) VALUES(?,?,?,?,?,'route',?,?,?)")
        .run(ticket.id,user,route.id,route.meters,ms,Date.now(),JSON.stringify(end.trace),Number(route.public===1 && data.share===true))
      const duel=data.lobby ? confirmRouteFinish(db,user,data.lobby,ticket.id,ms) : undefined
      db.prepare('DELETE FROM starts WHERE id=?').run(ticket.id)
      db.exec('RELEASE route_finish')
      return {id:ticket.id,duel}
    } catch(e) {
      db.exec('ROLLBACK TO route_finish; RELEASE route_finish')
      throw e
    }
  }
  if(action==='routes.start' && user){
    const id=randomUUID()
    db.prepare('DELETE FROM starts WHERE created<?').run(Date.now()-86400000)
    for(const row of db.prepare('SELECT id FROM starts WHERE owner=?').all(user)){
      if(!isLobbyTicket(db,row.id)) db.prepare('DELETE FROM starts WHERE id=?').run(row.id)
    }
    db.prepare('INSERT INTO starts VALUES(?,?,?,?)').run(id,user,route.id,Date.now())
    return {id}
  }
  if(action!=='routes.detail') throw Error('Unbekannte Aktion')
  const history=db.prepare('SELECT r.id,r.ms,r.created,r.points,r.eligible,u.name,u.id AS user_id FROM runs r JOIN users u ON u.id=r.user_id WHERE r.id IN (SELECT id FROM (SELECT id FROM runs WHERE route_id=? AND user_id=? ORDER BY created DESC LIMIT 100) UNION SELECT id FROM (SELECT id FROM runs WHERE route_id=? AND user_id=? ORDER BY ms LIMIT 1) UNION SELECT id FROM (SELECT id FROM (SELECT id,ms,row_number() OVER (PARTITION BY user_id ORDER BY ms,created) AS pos FROM runs WHERE route_id=? AND eligible=1) WHERE pos=1 ORDER BY ms LIMIT 100)) ORDER BY r.ms').all(route.id,user,route.id,user,route.id)
  return {...route,points:path,history:history.map(r=>({...r,points:JSON.parse(r.points)}))}
}
