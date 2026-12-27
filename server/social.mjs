import { decodeGhost } from '../src/lib/sprintGhost.ts';
import { randomUUID } from 'node:crypto';
import { determineDuelOutcome, validateDuelResultRows } from '../src/lib/duelOutcome.ts';
import { profilePerformance } from '../src/lib/profilePerformance.ts';
import { runnerMedals } from '../src/lib/runnerMedals.ts';
import { PRIVATE_START_WINDOW_MS } from '../src/street/privatePlan.ts';
import { SPRINT_DISTANCES as distances } from '../src/lib/sprintDistance.ts';

// Local beta only. No Supabase credentials, remote grants, service role or social
// state in the client. The authenticated request dispatcher supplies userId.
const initialized = new WeakSet();
function init(db) {
  if (initialized.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS sr_settings (
      user TEXT PRIMARY KEY, accepts INTEGER DEFAULT 1, listed INTEGER DEFAULT 0,
      city TEXT DEFAULT '', country TEXT DEFAULT '', notices INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS sr_blocks (actor TEXT, target TEXT, PRIMARY KEY(actor,target));
    CREATE TABLE IF NOT EXISTS sr_rooms (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, owner TEXT NOT NULL,
      pair TEXT UNIQUE, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sr_members (
      room TEXT, user TEXT, invitedBy TEXT, joined INTEGER, muted INTEGER DEFAULT 0,
      seen INTEGER DEFAULT 0, PRIMARY KEY(room,user)
    );
    CREATE INDEX IF NOT EXISTS sr_inbox ON sr_members(user, joined);
    CREATE TABLE IF NOT EXISTS sr_team_listings (room TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS sr_posts (
      id INTEGER PRIMARY KEY, room TEXT NOT NULL, author TEXT NOT NULL, at INTEGER,
      kind TEXT NOT NULL, body TEXT NOT NULL, voice TEXT, cancelled INTEGER DEFAULT 0,
      nonce TEXT NOT NULL, UNIQUE(author, nonce)
    );
    CREATE INDEX IF NOT EXISTS sr_by_room ON sr_posts(room, id);
    CREATE TABLE IF NOT EXISTS sr_dismissed_notices (
      user TEXT, run TEXT, PRIMARY KEY(user,run)
    );
    CREATE TABLE IF NOT EXISTS sr_votes (post INTEGER, user TEXT, choice INTEGER, PRIMARY KEY(post,user));
    CREATE TABLE IF NOT EXISTS sr_reports (
      reporter TEXT, post INTEGER, reason TEXT, at INTEGER, PRIMARY KEY(reporter,post)
    );
    CREATE TABLE IF NOT EXISTS sr_limits (actor TEXT, bucket TEXT, stamp INTEGER);
    CREATE INDEX IF NOT EXISTS sr_limits_actor ON sr_limits(actor,bucket,stamp);
  `);
  initialized.add(db);
}
function requireThat(condition, message = 'Aktion nicht verfügbar.') {
  if (!condition) throw new Error(message);
}
function clean(s, max = 48, min = 1) {
  requireThat(typeof s === 'string' && s.trim().length >= min && s.trim().length <= max, 'Eingabe prüfen.');
  return s.trim();
}
function slot(t) {
  requireThat(Number.isSafeInteger(t) && t > Date.now() && t <= Date.now() + 366*86400000, 'Wähle einen zukünftigen Termin.');
  return t;
}
function sprint(n) {
  requireThat(distances.includes(n), 'Ungültige Sprintdistanz.');
  return n;
}
const emptySettings = {accepts:1, listed:0, city:'', country:'', notices:1};
// Apply the same selection before pagination, record calculation and detail reads.
// Only sprints use a fixed distance. A route keeps its actual measured length.
const sprintMeters = distances.join(',');
export const visibleRun = `((r.route_id IS NULL AND r.distance IN (${sprintMeters}))
  OR (r.route_id IS NOT NULL AND r.mode='route'))`;
// Existing typed cards can outlive a retired sprint. Keep messages, unread
// counts and appointments in sync without changing the saved conversations.
const visiblePost = `CASE p.kind
  WHEN 'challenge' THEN json_extract(p.body,'$.challenge.distance') IN (${sprintMeters})
  WHEN 'result' THEN json_extract(p.body,'$.result.mode')='route'
    OR json_extract(p.body,'$.result.distance') IN (${sprintMeters})
  WHEN 'plan' THEN json_extract(p.body,'$.route') IS NOT NULL
    OR json_extract(p.body,'$.distance') IN (${sprintMeters})
  ELSE 1 END`;
const finishedRun = 'ms>0 AND distance>0';
const knownRun = `eligible=1 AND ${finishedRun}`;
const traceCheck = points => `CASE WHEN json_valid(${points}) THEN json_array_length(${points})>=2 ELSE 0 END`;
export const hasTrace = traceCheck('r.points');
export const indexedTrace = traceCheck('points');
const completeTraining = `r.mode IN ('solo','ghost') AND ${hasTrace}`;
const noBlock = 'NOT EXISTS(SELECT 1 FROM sr_blocks WHERE (actor=? AND target=u.id) OR (actor=u.id AND target=?))';

// History, form and prior PBs use one indexed pair check. Legacy pairs
// predate matches and may have two-sample traces. They count personally
// but never grant access to another runner's time or contact details.
export const provenDuel = `(r.mode='duel' AND r.eligible=1 AND r.duel_id IS NOT NULL AND r.duel_id<>''
  AND r.route_id IS NULL AND r.distance IN (${sprintMeters})
  AND (SELECT COUNT(*)=2 AND SUM(p.user_id<>r.user_id)=1 AND SUM(CASE
    WHEN p.mode='duel' AND p.eligible=1 AND p.route_id IS NULL AND p.distance=r.distance
      AND p.ms>0 AND typeof(p.ms)='integer' AND p.ms<=9007199254740991 AND json_valid(p.points)
    THEN CASE WHEN m.id IS NULL THEN json_array_length(p.points)>=2
      WHEN json_valid(m.payload) THEN
        json_extract(m.payload,'$.id')=p.duel_id AND json_extract(m.payload,'$.status')='completed'
        AND json_extract(m.payload,'$.target_distance_m')=p.distance
        AND p.user_id IN (json_extract(m.payload,'$.host_user_id'),json_extract(m.payload,'$.challenger_user_id'))
        AND json_array_length(p.points)>=3 AND json_extract(p.points,'$[0].ms')=0
        AND json_extract(p.points,'$[0].m')=0 AND json_extract(p.points,'$[#-1].ms')=p.ms
        AND json_extract(p.points,'$[#-1].m')=p.distance END
    END)=2
    FROM runs p LEFT JOIN matches m ON m.id=p.duel_id WHERE p.duel_id=r.duel_id))`;

// Public sprint tables historically include opt-in times without a duel
// reference. Keep those traced times, but never fall back to them when an
// identified pair loses its evidence. No contact or result access follows.
const sprintEvidence = `CASE WHEN r.duel_id IS NULL THEN ${hasTrace} ELSE ${provenDuel} END`;
// Keep the evidence lookup on the partial route index. An owner filter in
// this subquery would make SQLite re-read every point of the owner's traces.
const publicRouteTime = `(EXISTS(SELECT 1 FROM routes t WHERE t.id=r.route_id AND t.public=1)
  AND r.id IN (SELECT r.id FROM runs r WHERE r.route_id IS NOT NULL AND r.ms>0 AND ${hasTrace}))`;

// null = insufficient evidence; {} = complete but no direct comparison.
// The block and contact policy is deliberately separate from personal PBs.
export function duelComparison(db, me, run) {
  if (run.mode !== 'duel') return {};
  const match = db.prepare(`SELECT m.id, json_extract(m.payload,'$.host_user_id') AS host,
      json_extract(m.payload,'$.challenger_user_id') AS challenger
    FROM runs r LEFT JOIN matches m ON m.id=r.duel_id
    WHERE r.id=? AND r.user_id=? AND ${provenDuel}`).get(run.id, me);
  if (!match) return null;
  if (!match.id) return {};
  const pair=db.prepare('SELECT user_id, ms AS time_ms FROM runs WHERE duel_id=?').all(match.id);
  if (!validateDuelResultRows(pair, match.host, match.challenger)) return null;
  const opponent = pair.find(r => r.user_id !== me);
  const peer = db.prepare(`SELECT u.id, CASE WHEN s.listed=1 AND s.accepts=1 THEN u.name END AS name
    FROM users u LEFT JOIN sr_settings s ON s.user=u.id WHERE u.id=? AND ${noBlock}`)
    .get(opponent.user_id, me, me);
  if (!peer) return {};
  const result = { opponentMs: opponent.time_ms };
  if (peer.name && distances.includes(run.distance)) result.rival = { id: peer.id, name: peer.name };
  return result;
}

export async function social({db, userId, action, data = {}}) {
  init(db);
  const me = clean(userId, 64);
  const one = (q,...p) => db.prepare(q).get(...p);
  const all = (q,...p) => db.prepare(q).all(...p);
  const edit = (q,...p) => db.prepare(q).run(...p);
  const person = id => one(`SELECT u.id,u.name FROM users u WHERE u.id=? AND ${noBlock}`,id,me,me);
  requireThat(person(me), 'Bitte erneut anmelden.');
  const settings = id => one('SELECT accepts,listed,city,country,notices FROM sr_settings WHERE user=?',id) || emptySettings;
  const now = Date.now();
  function limit(bucket, count) {
    edit('DELETE FROM sr_limits WHERE stamp<?',now-60000);
    requireThat(one('SELECT COUNT(*) AS n FROM sr_limits WHERE actor=? AND bucket=?',me,bucket).n < count,
      'Zu viele Anfragen. Bitte warte kurz.');
    edit('INSERT INTO sr_limits VALUES (?,?,?)',me,bucket,now);
  }
  function publicRoute(id) {
    return one('SELECT id,name,meters FROM routes WHERE id=? AND public=1', clean(id,64));
  }
  // Look up only the runner's own card. The eight recent profile entries
  // and the 200-row history are display windows, not sharing rules.
  function shareCard(kind,id){
    requireThat(kind==='challenge'||kind==='result');
    const ghost=kind==='challenge';
    const query=db.prepare(`SELECT r.id,r.mode,r.distance,r.ms,r.eligible${ghost?',r.points':''}
      FROM runs r WHERE r.user_id=? AND r.created BETWEEN 0 AND ? AND ${finishedRun}
      ${id?'AND r.id=?':''}
      AND ((r.route_id IS NULL AND r.distance IN (${sprintMeters}) AND (${completeTraining} OR ${provenDuel}))
        ${ghost?'':`OR CASE WHEN r.mode='route' AND EXISTS (
          SELECT 1 FROM routes t WHERE t.id=r.route_id AND t.public=1) THEN ${hasTrace} ELSE 0 END`})
      ORDER BY r.created DESC,r.id`);
    const args=id?[me,now,id]:[me,now];
    if(!ghost)return query.get(...args)??null;
    // A trace can be complete for the archive but have gaps that make it
    // unusable as a Ghost. Never return the trace in a preview.
    for(const {points,...card} of query.iterate(...args)){
      if(decodeGhost(card.distance,{timeMs:card.ms,points:JSON.parse(points)}))return card;
    }
    return null;
  }
  function removeMember(room,id) {
    edit('DELETE FROM sr_votes WHERE user=? AND post IN (SELECT id FROM sr_posts WHERE room=?)',id,room);
    edit('DELETE FROM sr_members WHERE user=? AND room=?',id,room);
  }
  const members = room => all(`SELECT u.id,u.name,m.joined FROM sr_members m
    JOIN users u ON u.id=m.user WHERE m.room=?`,room);
  function invite(room,id) {
    limit('invite',8);
    const group = members(room);
    requireThat(group.length < 24 && person(id) && settings(id).accepts && !group.some(m=>m.id===id) &&
      !one(`SELECT 1 FROM sr_blocks b JOIN sr_members m ON m.room=? AND
        ((b.actor=m.user AND b.target=?) OR (b.target=m.user AND b.actor=?))`,room,id,id),
      'Einladung derzeit nicht möglich.');
    edit('INSERT INTO sr_members(room,user,invitedBy) VALUES(?,?,?)',room,id,me);
  }
  // Withdrawal is final for an open invitation, even if the same slot is
  // selected again later. A matched race has its own abort protocol.
  function withdraw(room,post=null,keepSlot=null){
    edit(`UPDATE matches SET payload=json_remove(json_set(payload,'$.location',NULL,'$.status','cancelled'),'$.invitation')
      WHERE json_extract(payload,'$.status') IN ('open','matched')
        AND json_extract(payload,'$.status')='open' AND json_extract(payload,'$.invitation.room')=?
        AND (? IS NULL OR json_extract(payload,'$.invitation.post')=?)
        AND (? IS NULL OR json_extract(payload,'$.invitation.slot')<>?)`,room,post,post,keepSlot,keepSlot);
  }
  function remove(room) {
    if(room.pair)withdraw(room.id);
    if(room.pair || room.owner===me) {
      edit('DELETE FROM sr_votes WHERE post IN (SELECT id FROM sr_posts WHERE room=?)',room.id);
      edit('DELETE FROM sr_team_listings WHERE room=?',room.id);
      edit('DELETE FROM sr_members WHERE room=?',room.id);
      // Retain reported content for the local operator only.
      edit('DELETE FROM sr_posts WHERE room=? AND NOT EXISTS (SELECT 1 FROM sr_reports WHERE post=sr_posts.id)',room.id);
      edit('DELETE FROM sr_rooms WHERE id=?',room.id);
    } else removeMember(room.id,me);
  }
  function overtakes() {
    // A previous record must lead the field when it was set. Show the current
    // record holder once per result and only while both profiles are listed.
    // Reuse the evidence check across the three correlated comparisons.
    return all(`WITH visible AS MATERIALIZED (
      SELECT r.id,r.user_id,r.distance,r.route_id,r.ms,r.created,u.name
      FROM runs r JOIN users u ON u.id=r.user_id JOIN sr_settings s ON s.user=u.id AND s.listed=1
      WHERE ${knownRun} AND r.created<=? AND ${noBlock}
      AND (r.route_id IS NULL AND r.distance IN (${sprintMeters}) AND ${sprintEvidence}
        OR ${publicRouteTime})
    )
    SELECT v.id,v.name,v.user_id AS runner,v.distance,v.route_id AS route,v.ms FROM visible v
    WHERE v.user_id<>? AND v.created>=? AND NOT EXISTS (
      SELECT 1 FROM sr_dismissed_notices WHERE user=? AND run=v.id
    ) AND EXISTS (
      SELECT 1 FROM visible prior WHERE prior.user_id=? AND prior.distance=v.distance
        AND prior.route_id IS v.route_id AND prior.created<v.created AND prior.ms>v.ms
        AND NOT EXISTS(SELECT 1 FROM visible at_time WHERE at_time.distance=prior.distance
          AND at_time.route_id IS prior.route_id AND at_time.created<=prior.created AND at_time.ms<prior.ms)
    ) AND NOT EXISTS (
      SELECT 1 FROM visible fastest WHERE fastest.distance=v.distance AND fastest.route_id IS v.route_id
        AND (fastest.ms<v.ms OR (fastest.ms=v.ms AND (fastest.created<v.created
          OR (fastest.created=v.created AND fastest.id<v.id))))
    ) ORDER BY v.created DESC LIMIT 10`,now,me,me,me,now-30*86400000,me,me);
  }
  function submit() {
    switch(action) {
      case 'social.profile': return profile({one,all,person,settings,me,now},data);
      case 'social.board': return board({all,me,settings,now},data);
      case 'social.settings': {
        const flags = ['accepts','listed','notices'].map(k => {
          requireThat(typeof data[k]==='boolean');
          return Number(data[k]);
        });
        edit(`INSERT OR REPLACE INTO sr_settings(user,accepts,listed,notices,city,country) VALUES(?,?,?,?,?,?)`,
          me,...flags,clean(data.city,40,0),clean(data.country,40,0));
        return {};
      }
      case 'social.lookup': {
        limit('lookup',24);
        const result = one(`SELECT u.id,u.name FROM users u WHERE u.name=? COLLATE NOCASE AND ${noBlock}`,
          clean(data.name,64),me,me);
        requireThat(result && result.id!==me,'Runner nicht gefunden.');
        return result;
      }
      case 'social.dismiss': {
        const run=clean(data.run,64);
        requireThat(settings(me).listed && settings(me).notices && overtakes().some(n=>n.id===run));
        edit('INSERT OR IGNORE INTO sr_dismissed_notices VALUES(?,?)',me,run);
        return {};
      }
      case 'social.inbox': {
        // Removing a member keeps the crew history. Apply the same author
        // visibility as social.thread to counts, ordering and reminders.
        const entries=all(`WITH visible AS NOT MATERIALIZED (
            SELECT p.id,p.room,p.author,p.at FROM sr_posts p JOIN users u ON u.id=p.author WHERE ${noBlock} AND ${visiblePost}
          )
          SELECT r.id,r.title,r.owner,r.pair IS NOT NULL AS direct,m.joined,m.muted,
          (SELECT name FROM users WHERE id=m.invitedBy) inviter,
          CASE WHEN m.joined IS NULL THEN 0 ELSE
            (SELECT COUNT(*) FROM visible p WHERE p.room=r.id AND p.id>m.seen AND p.author<>?) END unread,
          CASE WHEN m.joined IS NULL THEN r.created ELSE
            COALESCE((SELECT MAX(at) FROM visible p WHERE p.room=r.id),r.created) END activity
          FROM sr_members m JOIN sr_rooms r ON m.room=r.id WHERE m.user=? ORDER BY activity DESC`,me,me,me,me)
          .map(({title,...r}) => {
            const peer = r.direct && members(r.id).find(m=>m.id!==me);
            return {...r,name:peer ? peer.name : title,pending:!!peer && !peer.joined};
          });
        const events=[];
        const roomsById=new Map(entries.map(entry=>[entry.id,entry]));
        // Read the other vote only for a joined direct pair. A crew vote is
        // personal and must never implicitly schedule its author.
        for(const row of all(`SELECT p.room,p.author,p.id,p.body,v.choice,peer.user AS partner,reply.choice AS otherChoice
          FROM sr_posts p JOIN users u ON u.id=p.author JOIN sr_rooms r ON r.id=p.room
          JOIN sr_members m ON m.room=p.room AND m.user=? AND m.joined IS NOT NULL
          LEFT JOIN sr_votes v ON v.post=p.id AND v.user=m.user
          LEFT JOIN sr_members peer ON r.pair IS NOT NULL AND peer.room=m.room AND peer.user<>m.user AND peer.joined IS NOT NULL
          LEFT JOIN sr_votes reply ON reply.post=p.id AND reply.user=peer.user
          WHERE p.kind='plan' AND p.cancelled=0 AND p.at>=? AND ${noBlock} AND ${visiblePost}`,me,now-366*86400000,me,me)) {
          const entry=roomsById.get(row.room);
          if(row.choice===-1) continue;
          const body=JSON.parse(row.body);
          const mode=body.mode || (body.route?'route':'duel');
          // Old proposals without an explicit mode can still be read in chat.
          // They cannot authorize a private pin in sprints.reservation.
          if(entry.direct&&mode==='duel'&&body.mode!=='duel')continue;
          const privateDuel=!!entry.direct&&body.mode==='duel';
          let choice=row.choice,agreed=false;
          if(privateDuel){
            if(!row.partner||row.otherChoice===-1)continue;
            const host=row.author===me?row.choice:row.otherChoice;
            const guest=row.author===me?row.otherChoice:row.choice;
            agreed=guest!==null&&(host===null||host===guest);
            if(agreed)choice=guest;
          }
          const time=choice===null ? body.times.find(t=>t>now) : body.times[choice];
          // Keep the link to the agreement while a late start is allowed.
          // This is a chat reminder, never evidence of a live match.
          const startUntil=agreed && time<=now ? time+PRIVATE_START_WINDOW_MS : null;
          if(time>now || startUntil>now) events.push({id:row.id,room:row.room,title:entry.name,distance:body.distance || null,
            ...(startUntil?{startUntil}:{}),
            mode,time,voted:row.choice!==null,muted:entry.muted,...(privateDuel?{privateDuel,agreed}:{})});
        }
        // Upcoming plans retain priority. Among past appointments the
        // most recent is the most useful fallback for the home shortcut.
        events.sort((a,b)=>a.startUntil ? b.startUntil ? b.time-a.time : 1 : b.startUntil ? -1 : a.time-b.time);
        const preferences=settings(me);
        return {events:events.slice(0,40),next:preferences.notices?events.find(e=>!e.muted&&(e.privateDuel?e.agreed:e.voted)):null,
          notices:preferences.listed&&preferences.notices?overtakes():[],rooms:entries.filter(e=>e.joined),invites:entries.filter(e=>!e.joined),
          settings:preferences,blocked:all('SELECT id,name FROM users JOIN sr_blocks ON target=id WHERE actor=?',me)};
      }
      case 'social.block':
      case 'social.unblock': {
        const id=clean(data.id,64);
        requireThat(id!==me);
        if(action==='social.unblock') edit('DELETE FROM sr_blocks WHERE actor=? AND target=?',me,id);
        else {
          requireThat(person(id));
          edit('INSERT INTO sr_blocks VALUES(?,?)',me,id);
          for(const row of all(`SELECT r.* FROM sr_rooms r JOIN sr_members a ON r.id=a.room
            JOIN sr_members b ON r.id=b.room WHERE a.user=? AND b.user=?`,me,id)) {
            if(row.owner===me && !row.pair) removeMember(row.id,id);
            else remove(row);
          }
        }
        return {};
      }
      case 'social.create': {
        const peer = data.peer ? clean(data.peer,64) : null;
        requireThat(peer!==me,'Wähle einen anderen Runner.');
        const pair = peer ? [me,peer].sort().join('/') : null;
        if(pair) {
          const existing=one('SELECT id FROM sr_rooms WHERE pair=?',pair);
          if(existing) return existing;
        }
        limit('create',8);
        const id=randomUUID();
        edit('INSERT INTO sr_rooms VALUES(?,?,?,?,?)',id,peer ? '' : clean(data.title),me,pair,now);
        edit('INSERT INTO sr_members(room,user,joined) VALUES(?,?,?)',id,me,now);
        if(peer) invite(id,peer);
        return {id};
      }
    }
    const room=clean(data.room,64);
    const r=one('SELECT r.*,m.joined FROM sr_rooms r JOIN sr_members m ON r.id=m.room WHERE r.id=? AND m.user=?',room,me);
    requireThat(r,'Kein Zugriff auf diesen Chat.');
    if(action==='social.leave') { remove(r); return {}; }
    if(action==='social.accept') {
      requireThat(!r.joined);
      edit('UPDATE sr_members SET joined=? WHERE room=? AND user=?',now,room,me);
      return {};
    }
    requireThat(r.joined,'Bitte erst die Einladung annehmen.');
    if(action==='social.invite') {
      requireThat(!r.pair && r.owner===me);
      invite(room, clean(data.id,64)); return {};
    }
    if(action==='social.kick') {
      const id=clean(data.id,64);
      requireThat(!r.pair && r.owner===me && id!==me);
      removeMember(room,id);
      return {};
    }
    if(action==='social.mute') {
      edit('UPDATE sr_members SET muted=? WHERE room=? AND user=?',Number(data.muted===true),room,me);
      return {};
    }
    if(action==='social.team-listing') {
      requireThat(!r.pair && r.owner===me && typeof data.listed==='boolean');
      if(data.listed) edit('INSERT OR IGNORE INTO sr_team_listings VALUES(?)',room);
      else edit('DELETE FROM sr_team_listings WHERE room=?',room);
      return {};
    }
    if(action==='social.thread') {
      const before = data.before==null ? Number.MAX_SAFE_INTEGER : cleanPost(data.before);
      const posts=all(`SELECT p.id,p.author,u.name,p.kind,p.body,p.cancelled,p.at,
          CASE WHEN p.cancelled AND p.author=? THEN p.nonce END AS revokedNonce
          FROM sr_posts p JOIN users u ON u.id=p.author
        WHERE p.room=? AND p.id<? AND ${noBlock} AND ${visiblePost} ORDER BY p.id DESC LIMIT 50`,me,room,before,me,me).reverse()
        .map(p=>({...p,body:JSON.parse(p.body),votes:[],route:null}));
      // A room polls while visible. Batch just this page of authorized
      // posts and recheck membership, blocks and public status every read.
      const plans=new Map(),routeIds=new Set();
      for(const post of posts){
        if(post.kind==='plan')plans.set(post.id,post);
        if(post.body.route)routeIds.add(clean(post.body.route,64));
      }
      if(plans.size){
        const votes=all(`SELECT v.post,v.choice,u.name,u.id FROM sr_votes v JOIN users u ON u.id=v.user
          JOIN sr_members m ON m.user=v.user AND m.room=? AND m.joined IS NOT NULL
          WHERE v.post IN (SELECT value FROM json_each(?)) AND ${noBlock}
          ORDER BY v.post,v.user`,room,JSON.stringify([...plans.keys()]),me,me);
        for(const {post,...vote} of votes)plans.get(post).votes.push(vote);
      }
      if(routeIds.size){
        const visible=new Map(all(`SELECT id,name,meters FROM routes WHERE public=1
          AND id IN (SELECT value FROM json_each(?))`,JSON.stringify([...routeIds])).map(r=>[r.id,r]));
        for(const post of posts)if(post.body.route)post.route=visible.get(post.body.route)||null;
      }
      const people=members(room);
      const peer=r.pair && people.find(m=>m.id!==me);
      return {id:room,title:peer?peer.name:r.title,owner:r.owner,direct:!!peer,pending:!!peer&&!peer.joined,people,posts,
        listed:!!one('SELECT 1 FROM sr_team_listings WHERE room=?',room)};
    }
    if(action==='social.share-preview'){
      requireThat(!r.pair || members(room).every(m=>m.joined),'Antwort auf Anfrage ausstehend.');
      return shareCard(data.kind);
    }
    if(action==='social.receipt'){
      return one('SELECT id FROM sr_posts WHERE room=? AND author=? AND nonce=? AND cancelled=0',
        room,me,clean(data.nonce,64))??null;
    }
    if(action==='social.send') {
      const nonce=clean(data.nonce,64);
      const previous=one('SELECT id FROM sr_posts WHERE room=? AND author=? AND nonce=?',room,me,nonce);
      if(previous) return previous;
      requireThat(!r.pair || members(room).every(m=>m.joined),'Antwort auf Anfrage ausstehend.');
      limit('send',30);
      let body={}, voice=null;
      switch(data.kind) {
        case 'text': body.text=clean(data.text,1000); break;
        case 'voice':
          limit('voice',5);
          voice=clean(data.voice,220000);
          requireThat(/^data:audio\/(?:webm|mp4|ogg)(?:;codecs=opus)?;base64,[A-Za-z0-9+/]+=*$/.test(voice),'Audioformat nicht unterstützt.');
          break;
        case 'profile': body.runner=me; break;
        case 'challenge': {
          const run=shareCard('challenge',clean(data.run,64));
          requireThat(run,'Keine durchgehende Sprintspur.');
          body.challenge={id:run.id,distance:run.distance,ms:run.ms};
          break;
        }
        case 'result': {
          const result=shareCard('result',clean(data.run,64));
          requireThat(result,'Dieser Lauf kann nicht geteilt werden.');
          body.result=result;
          break;
        }
        case 'route':
        case 'plan': {
          if(data.route) {
            requireThat(publicRoute(data.route),'Nur öffentliche Strecken können geteilt werden.');
            body.route=clean(data.route,64);
          } else {
            requireThat(data.kind==='plan');
            body.distance=sprint(data.distance);
          }
          if(data.kind==='plan') {
            requireThat(Array.isArray(data.times) && data.times.length>=1 && data.times.length<=4);
            body.times=[...new Set(data.times.map(slot))].sort((a,b)=>a-b);
            body.mode=body.route?'route':(data.mode||'duel');
            requireThat(['duel','solo','ghost','route'].includes(body.mode) && (body.mode!=='route'||body.route));
          }
          break;
        }
        default: throw new Error('Unbekannter Nachrichtentyp.');
      }
      const result=edit('INSERT INTO sr_posts(room,author,at,kind,body,voice,nonce) VALUES(?,?,?,?,?,?,?)',
        room,me,now,data.kind,JSON.stringify(body),voice,nonce);
      return {id:result.lastInsertRowid};
    }
    const post=cleanPost(data.post);
    const p=one(`SELECT p.author,p.kind,p.cancelled,p.body FROM sr_posts p JOIN users u ON p.author=u.id
      WHERE p.id=? AND p.room=? AND ${noBlock} AND ${visiblePost}`,post,room,me,me);
    requireThat(p);
    switch(action) {
      case 'social.seen':
        edit('UPDATE sr_members SET seen=max(seen,?) WHERE user=? AND room=?',post,me,room);
        break;
      case 'social.challenge': {
        requireThat(p.kind==='challenge' && !p.cancelled && person(p.author));
        const {challenge}=JSON.parse(p.body);
        const row=one('SELECT ms,points,distance FROM runs WHERE id=? AND user_id=? AND route_id IS NULL',challenge.id,p.author);
        const ghost=row && decodeGhost(row.distance,{timeMs:row.ms,points:JSON.parse(row.points)});
        requireThat(ghost && row.distance===challenge.distance && row.ms===challenge.ms);
        return {...ghost,distance:row.distance,name:person(p.author).name};
      }
      case 'social.voice':
        requireThat(p.kind==='voice');
        return one('SELECT voice FROM sr_posts WHERE id=?',post);
      case 'social.report':
        requireThat(p.author!==me);
        limit('report',6);
        edit('INSERT OR REPLACE INTO sr_reports VALUES(?,?,?,?)',me,post,clean(data.reason,200),now);
        break;
      case 'social.cancel':
        requireThat(p.author===me && (p.kind==='plan'||p.kind==='challenge'));
        if(r.pair&&p.kind==='plan')withdraw(room,post);
        edit('UPDATE sr_posts SET cancelled=1 WHERE id=?',post);
        break;
      case 'social.vote': {
        requireThat(p.kind==='plan' && !p.cancelled);
        const {times}=JSON.parse(p.body);
        const choice=data.choice;
        requireThat(Number.isInteger(choice) && (choice===-1 || times[choice]>now),'Termin bereits vorbei.');
        if(r.pair)withdraw(room,post,times[choice]??null);
        edit('INSERT OR REPLACE INTO sr_votes VALUES(?,?,?)',post,me,choice);
        break;
      }
      default: throw new Error('Aktion nicht verfügbar.');
    }
    return {};
  }
  // Synchronous savepoint: a failed invite also rolls back room creation.
  db.exec('SAVEPOINT social_request');
  try {
    const result=submit();
    db.exec('RELEASE social_request');
    return result;
  } catch(e) {
    db.exec('ROLLBACK TO social_request; RELEASE social_request');
    throw e;
  }
}
function cleanPost(n) {
  requireThat(Number.isSafeInteger(n) && n>0);
  return n;
}

// History rows never include samples. Keep the route classification when
// its author withdraws access, but omit the now unusable destination.
const historyFields = `r.id,r.user_id,r.distance,
  CASE WHEN r.route_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM routes t WHERE t.id=r.route_id AND (t.owner=r.user_id OR t.public=1)
  ) THEN r.route_id END AS route_id,
  r.duel_id,r.ms,r.speed,r.accel,r.steps,r.created,r.mode,
  CASE WHEN r.mode='duel' THEN ${provenDuel} IS TRUE ELSE r.eligible END AS eligible,
  ${hasTrace} AS complete`;

export function personalHistory(db, me, includeRecords) {
  const now=Date.now();
  const runs=me ? db.prepare(`SELECT ${historyFields} FROM runs r
    WHERE r.user_id=? AND r.created BETWEEN 0 AND ? AND ${visibleRun} ORDER BY r.created DESC,r.id LIMIT 200`).all(me,now) : [];
  if(!includeRecords) return {runs};
  // The 200-row feed is not the scope of a personal record. Rank only
  // candidate IDs first and read only the winning projections.
  const records=me ? db.prepare(`WITH ranked AS (
      SELECT r.id,row_number() OVER (PARTITION BY r.distance ORDER BY r.ms,r.created DESC,r.id) AS pos
      FROM runs r WHERE r.user_id=? AND r.route_id IS NULL AND r.ms>0 AND r.created BETWEEN 0 AND ?
        AND r.distance IN (${sprintMeters})
        AND ((${completeTraining}) OR ${provenDuel})
    ) SELECT ${historyFields} FROM ranked JOIN runs r ON r.id=ranked.id WHERE ranked.pos=1`)
    .all(me,now) : [];
  return {runs,recordRuns:Object.fromEntries(records.map(row=>[row.distance,row]))};
}

export function leaders(db,distance=100,viewer=null) {
  init(db);
  return db.prepare(`SELECT u.name,r.user_id,MIN(r.ms) AS ms,r.distance FROM runs r
    JOIN users u ON r.user_id=u.id JOIN sr_settings s ON s.user=u.id AND s.listed=1
    WHERE ${knownRun} AND r.distance=? AND r.route_id IS NULL
      AND r.created BETWEEN 0 AND ? AND ${noBlock} AND ${sprintEvidence}
    GROUP BY r.user_id ORDER BY ms,r.user_id LIMIT 3`).all(sprint(distance),Date.now(),viewer,viewer);
}
function board({all,me,now,settings},data) {
  const distance=sprint(data.distance);
  const own=settings(me);
  const start=data.season ? Date.UTC(new Date(now).getUTCFullYear(),new Date(now).getUTCMonth(),1) : 0;
  let filter='', params=[];
  if(data.scope==='city' || data.scope==='country') {
    const field=data.scope;
    requireThat(own[field] && own.listed,'Bitte zuerst Region und Freigabe in Rivals festlegen.');
    filter=`AND s.${field}=? COLLATE NOCASE`; params.push(own[field]);
    if(field==='city') { filter+=' AND s.country=? COLLATE NOCASE'; params.push(own.country); }
  }
  const scores=all(`SELECT u.id,u.name,s.city,s.country,MIN(r.ms) AS ms FROM runs r JOIN users u ON r.user_id=u.id
    JOIN sr_settings s ON s.user=u.id AND s.listed=1
    WHERE ${knownRun} AND r.distance=? AND r.route_id IS NULL AND r.created BETWEEN ? AND ?
    AND ${noBlock} ${filter} AND ${sprintEvidence} GROUP BY u.id ORDER BY ms,u.id`,distance,start,now,me,me,...params);
  const cities=new Map(), byId=new Map();
  let rank=0;
  scores.forEach((s,i)=>{
    byId.set(s.id,s);
    if(!i || scores[i-1].ms!==s.ms) rank=i+1;
    s.rank=rank;
    if(s.city) {
      const label=[s.city,s.country].filter(Boolean).join(', ');
      const key=label.toLowerCase();
      const entry=cities.get(key) || {label,n:0,total:0};
      entry.total+=s.ms; entry.n++; cities.set(key,entry);
    }
  });
  const mine=byId.get(me);
  let similar=mine ? undefined : null;
  if(mine) {
    let gap=Infinity;
    for(const s of scores) {
      if(s===mine) continue;
      const delta=Math.abs(s.ms-mine.ms);
      // Keep the first equal gap in SQL order (ms, id). Later times cannot be closer.
      if(delta<gap) { similar=s; gap=delta; }
      if(s.ms>=mine.ms) break;
    }
  }
  const teams=all(`SELECT r.id,r.title,m.user FROM sr_rooms r JOIN sr_members m ON m.room=r.id
    WHERE r.pair IS NULL AND m.joined IS NOT NULL AND (
      EXISTS (SELECT 1 FROM sr_team_listings t WHERE t.room=r.id) OR EXISTS (
        SELECT 1 FROM sr_members self WHERE self.room=r.id AND self.user=? AND self.joined IS NOT NULL
      ))`,me);
  const groups=new Map();
  for(const t of teams) {
    const member=byId.get(t.user);
    if(!member) continue;
    const entry=groups.get(t.id) || {id:t.id,label:t.title,n:0,total:0};
    entry.total+=member.ms;entry.n++;groups.set(t.id,entry);
  }
  const normalized=map=>[...map.values()].filter(g=>g.n>=2).map(g=>({...g,ms:Math.round(g.total/g.n)}))
    .sort((a,b)=>a.ms-b.ms).slice(0,100);
  return {listed:own.listed===1,mine,similar,scores:scores.slice(0,100),cities:normalized(cities),teams:normalized(groups)};
}

function profile({all,person,settings,me,now},data) {
  const id=data.id ? clean(data.id,64) : me;
  const p=person(id); requireThat(p,'Profil nicht verfügbar.');
  const {listed,city,country}=settings(id);
  if(id!==me && !listed) return {...p,private:true};
  const own=id===me;
  const rows=all(`SELECT r.id,r.distance,r.distance AS target_distance_m,r.ms,r.speed AS max_speed_mps,r.accel AS max_accel_mps2,
    r.created,r.mode,r.duel_id,r.route_id,r.eligible, t.public AS route_public,t.owner AS route_owner
    FROM runs r LEFT JOIN routes t ON t.id=r.route_id
    WHERE r.user_id=? AND ${finishedRun} AND r.created BETWEEN 0 AND ? AND ${visibleRun}
    AND (r.mode<>'duel' OR ${provenDuel})
    AND (eligible=1 OR (? AND (r.mode='route' OR (${completeTraining}))))
    AND (r.route_id IS NULL OR t.public=1 OR ?)
    ORDER BY r.created DESC,r.id`,id,now,Number(own),Number(own));
  const sprints=rows.filter(r=>!r.route_id && distances.includes(r.distance));
  const distance=data.distance ? sprint(data.distance) : sprints[0]?.distance || 100;
  const periodStart=now-28*86400000;
  // Both radar traces must pass the same evidence check. Keep these rows
  // separate from the profile's historical awards and previous 28-day view.
  const evidence=!own && data.compare===true ? all(`SELECT r.user_id,r.distance,r.distance AS target_distance_m,r.ms,r.speed AS max_speed_mps,
    r.accel AS max_accel_mps2,r.created,r.mode,r.duel_id,r.route_id,r.eligible
    FROM runs r WHERE r.user_id IN (?,?) AND ${knownRun} AND r.created>? AND r.created<=?
      AND (${provenDuel}
        OR (r.route_id IS NULL AND r.duel_id IS NULL AND r.distance=? AND ${completeTraining})
        OR (r.mode='route' AND r.duel_id IS NULL AND ${publicRouteTime}))
    ORDER BY r.created DESC,r.id`,me,id,periodStart,now,distance) : null;
  const viewer=evidence?.filter(r=>r.user_id===me);
  // Read only pairs referenced by already visible results. A single bound
  // JSON array avoids a query per race and SQLite's variable-count limit.
  const duelsById=new Map();
  const ids=(viewer?rows.concat(viewer):rows).filter(r=>r.mode==='duel' && r.duel_id && !r.route_id).map(r=>r.duel_id);
  if(ids.length){
    const peers=all(`SELECT duel_id,distance,user_id,ms AS time_ms FROM runs
      WHERE duel_id IN (SELECT value FROM json_each(?)) AND mode='duel'
        AND route_id IS NULL AND ${knownRun}`,JSON.stringify(viewer?[...new Set(ids)]:ids));
    for(const entry of peers){
      const pair=duelsById.get(entry.duel_id) || [];
      pair.push(entry);
      duelsById.set(entry.duel_id,pair);
    }
  }
  const records={},duels=[],solo=[];
  let improved=false, endurance=0;
  for(const row of [...rows].reverse()) {
    if(row.route_id) { endurance=Math.max(endurance,row.distance); continue; }
    if(!distances.includes(row.distance)) continue;
    const date=new Date(row.created).toISOString();
    if(row.mode==='duel') {
      if(!row.duel_id) continue;
      const pair=(duelsById.get(row.duel_id)||[]).filter(r=>r.distance===row.distance);
      const outcome=determineDuelOutcome(pair,id,'completed');
      if(outcome==='pending') continue;
      duels.push({completed:true,distanceM:row.distance,timeMs:row.ms,occurredAt:date,outcome,versusMe:id!==me&&pair.some(r=>r.user_id===me)});
    } else solo.push({run_state:'finished',elapsed_ms:row.ms,created_at:date,target_distance_m:row.distance});
    const last=records[row.distance];
    if(last && row.ms<last) improved=true;
    records[row.distance]=Math.min(last || Infinity,row.ms);
  }
  duels.reverse(); // Current streak starts with the most recent duel.
  // Derived, deterministic awards: refreshing, retrying or viewing a profile
  // never increments a counter. One award per condition, not per attempt.
  const medals=runnerMedals(duels,solo,now).map(m=>({...m,xp:50}));
  const ghostMedal=medals.find(m=>m.id==='first-ghost');
  ghostMedal.earned=solo.length>0;
  const triple=medals.find(m=>m.id==='triple-distance');
  if(!triple.earned) {
    triple.description='Sprinttraining über 50, 60 und 100 m';
    triple.earned=distances.every(d=>solo.some(r=>r.target_distance_m===d));
  }
  medals.push(
    {id:'record',name:'PERSONAL BEST',description:'Eigene Sprintzeit verbessert',earned:improved,xp:100},
    {id:'steady',name:'RHYTHM',description:'An drei verschiedenen UTC-Tagen aktiv',earned:new Set(rows.map(r=>Math.floor(r.created/86400000))).size>=3,xp:75},
    {id:'route',name:'EXPLORER',description:'Erste Street Route abgeschlossen',earned:endurance>0,xp:50});
  const xp=medals.reduce((sum,m)=>sum+(m.earned?m.xp:0),0);
  const form=sprints.filter(r=>r.distance===distance && now-r.created<28*86400000).slice(0,10).map(r=>r.ms).reverse();
  const avg=form.reduce((sum,t)=>sum+t,0)/form.length;
  const spread=form.length>=3 ? Math.sqrt(form.reduce((sum,t)=>sum+(t-avg)**2,0)/form.length) : null;
  const {speed,acceleration}=profilePerformance([],sprints.filter(r=>r.distance===distance));
  const speeds=own && !data.distance ? Object.fromEntries(distances.map(d=>[
    d,d===distance ? speed : profilePerformance([],sprints.filter(r=>r.distance===d)).speed
  ])) : undefined;
  const wins=duels.filter(d=>d.outcome==='won').length;
  const streak=duels.findIndex(d=>d.outcome!=='won');
  const h2h=duels.filter(d=>d.versusMe);
  const comparison={
    current:measuredDna(evidence?.filter(r=>r.user_id===id)??rows,duels,distance,periodStart,now),
    baseline:measuredDna(rows,duels,distance,now-56*86400000,periodStart),
  };
  if(viewer){
    const contests=viewer.filter(r=>r.mode==='duel').map(r=>({
      occurredAt:new Date(r.created).toISOString(),
      outcome:determineDuelOutcome(duelsById.get(r.duel_id)||[],me,'completed'),
    })).filter(d=>d.outcome!=='pending');
    comparison.viewer=measuredDna(viewer,contests,distance,periodStart,now);
  }
  return {...p,listed,city,country,xp,level:Math.floor(xp/100)+1,medals,records,form,distance,speeds,
    dna:{speed,acceleration,spread,endurance:endurance || null,wins,duels:duels.length,streak:streak===-1?duels.length:streak},
    comparison,
    h2h:{wins:h2h.filter(d=>d.outcome==='won').length,losses:h2h.filter(d=>d.outcome==='lost').length,n:h2h.length},
    recent:rows.slice(0,8).map(r=>({id:r.id,mode:r.mode,distance:r.distance,ms:r.ms,created:r.created,
      eligible:!!r.eligible,routeId:r.route_public||r.route_owner===me?r.route_id:null,shareable:!r.route_id||!!r.route_public}))};
}

function measuredDna(rows,duels,distance,start,end) {
  const window=rows.filter(r=>r.eligible && r.created>start && r.created<=end);
  const sprintRows=window.filter(r=>!r.route_id&&r.distance===distance);
  const {speed,acceleration}=profilePerformance([],sprintRows);
  const matches=duels.filter(d=>Date.parse(d.occurredAt)>start&&Date.parse(d.occurredAt)<=end);
  const mean=sprintRows.reduce((total,row)=>total+row.ms,0)/sprintRows.length;
  return {speed,acceleration,reaction:null,
    endurance:window.reduce((longest,row)=>row.route_id?Math.max(longest,row.distance):longest,0)||null,
    consistency:sprintRows.length>=3 ? Math.sqrt(sprintRows.reduce((sum,row)=>sum+(row.ms-mean)**2,0)/sprintRows.length) : null,
    competition:matches.length ? matches.filter(d=>d.outcome==='won').length/matches.length : null};
}
