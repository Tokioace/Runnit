import {parseLook,choices} from '../src/street/motion/settings.ts'
import {review, reviewRun} from './review.mjs'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID, randomBytes, scrypt, timingSafeEqual, createHash} from 'node:crypto'
import {promisify} from 'node:util'
import {isValidDisplayName} from '../src/lib/accountProfile.ts'
import {social, leaders, personalHistory, visibleRun, indexedTrace} from './social.mjs'
import {lobby} from './routeLobby.mjs'
import {routes} from './routes.mjs'
import {sprintRequest, attachRun} from './sprints.mjs'

const derive=promisify(scrypt)
const digest=s=>createHash('sha256').update(s).digest('hex')

export function database(filename=':memory:') {
  const db=new DatabaseSync(filename)
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER);
    CREATE TABLE IF NOT EXISTS routes(id TEXT PRIMARY KEY,owner TEXT,name TEXT,public INTEGER,meters REAL,points TEXT,parent TEXT);
    CREATE TABLE IF NOT EXISTS starts(id TEXT PRIMARY KEY,owner TEXT,route TEXT,created INTEGER);
    CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,user_id TEXT,route_id TEXT,duel_id TEXT,distance REAL,ms INTEGER,speed REAL,accel REAL,steps INTEGER,mode TEXT,created INTEGER,points TEXT,eligible INTEGER,UNIQUE(user_id,duel_id));
    CREATE INDEX IF NOT EXISTS sr_history_order ON runs(user_id,created DESC,id);
    CREATE INDEX IF NOT EXISTS sr_duels ON runs(duel_id) WHERE duel_id IS NOT NULL;
    -- Validate long paths at write time. Keep points out of the index and
    -- use the same test as the history view (without the query alias).
    CREATE INDEX IF NOT EXISTS sr_route_times ON runs(route_id,user_id,ms,created,id,eligible)
      WHERE route_id IS NOT NULL AND ms>0 AND ${indexedTrace};
    CREATE TABLE IF NOT EXISTS outfits(owner TEXT PRIMARY KEY,look TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ghosts(id TEXT PRIMARY KEY,owner TEXT,payload TEXT);
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,payload TEXT);
    CREATE INDEX IF NOT EXISTS sr_live_matches ON matches(json_extract(payload,'$.status'))
      WHERE json_extract(payload,'$.status') IN ('open','matched');
  `)
  leaders(db) // Initialize shared social visibility policies before map lookups.
  return db
}
export function handler(db,portal){
  let since=0, attempts=0
  return async(req,res,next)=>{
    if(req.url!=='/api/street') return next()
    res.setHeader('content-type','application/json')
    res.setHeader('cache-control','no-store')
    const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
    try {
      if(req.method!=='POST' || req.headers['content-type']!=='application/json' || !req.headers['x-runner'] ||
        req.headers['sec-fetch-site']==='cross-site' || (req.headers.origin && new URL(req.headers.origin).host!==req.headers.host &&
          (!portal||req.headers.origin!=='https://'+portal)))
        return send(403,{error:'Ungültige Anfrage'})
      const chunks=[]
      let size=0
      for await(const part of req){
        if((size+=part.length)>1572864) return send(413,{error:'Nachricht zu groß'})
        chunks.push(part)
      }
      const {action,data}=JSON.parse(Buffer.concat(chunks).toString())
      if(typeof action!=='string'|| !data || typeof data!=='object') throw Error('Ungültige Anfrage')
      const session=digest(req.headers.cookie?.match(/(?:^|; *)street=([a-f0-9]{64})\b/)?.[1]||'')
      const current=db.prepare('SELECT id,name FROM sessions JOIN users ON owner=id WHERE sessions.hash=? AND expires>?').get(session,Date.now())
      const user=current?.id??null
      if(action==='session') return send(200,current||null)
      if(req.headers['x-runner']!==(user||'guest')) return send(401,{error:'Konto geändert. Bitte neu laden.'})
      if(action==='register'||action==='login'){
        if(Date.now()>since+60000){since=Date.now();attempts=0}
        if(++attempts>35) return send(429,{error:'Bitte eine Minute warten.'})
        const {name,password}=data
        if(typeof name!=='string'||!isValidDisplayName(name)||typeof password!=='string'||password.length<8||password.length>128)
          throw Error('Bitte Runner-Namen (3–24 Zeichen) und Testpasswort (8–128 Zeichen) prüfen.')
        const existing=db.prepare('SELECT * FROM users WHERE name=?').get(name)
        const id=existing?.id||randomUUID()
        const hash=await derive(password,id,64)
        if(action==='register'){
          if(existing) throw Error('Runner-Name bereits vergeben')
          db.prepare('INSERT INTO users VALUES(?,?,?)').run(id,name,hash.toString('hex'))
        } else if(!existing || !timingSafeEqual(hash,Buffer.from(existing.hash,'hex'))) throw Error('Anmeldedaten prüfen')
        const token=randomBytes(32).toString('hex')
        db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(Date.now(),session)
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),id,Date.now()+86400000)
        res.setHeader('set-cookie','street='+token+'; HttpOnly; SameSite=Strict; Path=/api; Max-Age=86400'+(req.headers.origin?.startsWith('https:')?'; Secure':''))
        return send(200,{id,name:existing?.name||name})
      }
      if(action==='logout'){
        db.prepare('DELETE FROM sessions WHERE hash=?').run(session)
        res.setHeader('set-cookie','street=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0')
        return send(200,{ok:true})
      }
      if(action==='summary'){
        const history=personalHistory(db,user,data.historyOnly===true)
        return send(200,data.historyOnly===true?history:{...history,leaders:leaders(db,data.distance,user)})
      }
      if(action==='routes.list'||action==='routes.detail') return send(200,routes(db,user,action,data))
      if(!user) return send(401,{error:'Bitte anmelden'})
      if(action==='outfit.save'){
        const clean=parseLook(data.look)
        // The first editor saved eleven fields before the body model was selectable.
        if(Object.keys(choices).some(k=>!(k==='model' && data.look?.model===undefined) && data.look?.[k]!==clean[k]))throw Error('Ungültiger Look')
        db.prepare('INSERT OR REPLACE INTO outfits VALUES(?,?)').run(user,JSON.stringify(clean))
        return send(200,{ok:true})
      }
      if(action==='outfit.load'){
        const saved=db.prepare('SELECT look FROM outfits WHERE owner=?').get(user)
        return send(200,saved?parseLook(JSON.parse(saved.look)):null)
      }
      if(action==='outfit.clear'){
        db.prepare('DELETE FROM outfits WHERE owner=?').run(user)
        return send(200,{ok:true})
      }
      if(action.startsWith('social.')) return send(200,await social({db,userId:user,action,data}))
      if(action.startsWith('routes.')) return send(200,routes(db,user,action,data))
      if(action.startsWith('lobby.')) return send(200,lobby(db,user,action,data))
      if(action==='sprint') return send(200,sprintRequest(db,user,data))
      if(action==='run.save') return send(200,attachRun(db,user,data))
      if(action==='run.review') return send(200,review(db,user,data))
      if(action==='run.read'){
        const row=db.prepare(`SELECT rowid, * FROM runs r WHERE id=? AND user_id=? AND ${visibleRun}`).get(data.id,user)
        if(row){
          const route=row.route_id&&db.prepare('SELECT points FROM routes WHERE id=? AND (owner=? OR public=1)').get(row.route_id,user)
          const {rowid,...details}=row
          const {opponentMs,rival,...review}=reviewRun(db,user,row)
          if(row.mode==='duel'&&!review.complete)details.eligible=0
          return send(200,{...details,route_id:route?row.route_id:null,opponentMs,rival,review,path:route?JSON.parse(route.points):undefined,points:JSON.parse(row.points||'[]')})
        }
      }
      send(404,{error:'Nicht verfügbar'})
    } catch(e) {
      send(400,{error:e.constructor===Error && !e.code ? e.message : 'Anfrage konnte nicht verarbeitet werden'})
    }
  }
}
