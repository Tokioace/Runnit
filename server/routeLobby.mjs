import { randomUUID } from 'node:crypto';

// Local preview only. The route owner must have published this exact version.
// Do not expose coordinates, GPS traces or the other runner's start ticket.
const timeout = 30000;
function init(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS route_lobbies (
      id TEXT PRIMARY KEY, route TEXT NOT NULL, host TEXT NOT NULL, guest TEXT,
      created INTEGER NOT NULL, epoch INTEGER, state TEXT NOT NULL,
      hostSeen INTEGER NOT NULL, guestSeen INTEGER,
      hostReady INTEGER DEFAULT 0, guestReady INTEGER DEFAULT 0,
      hostTicket TEXT UNIQUE, guestTicket TEXT UNIQUE, hostMs INTEGER, guestMs INTEGER
    );
    CREATE INDEX IF NOT EXISTS route_lobby_open ON route_lobbies(state,route);
  `);
}
function check(value, message = 'Duell nicht verfügbar.') {
  if (!value) throw Error(message);
}
function blocked(db, a, b) {
  return db.prepare('SELECT 1 FROM sr_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)')
    .get(a,b,b,a);
}
function cancel(db, row) {
  if (row.state === 'completed' || row.state === 'aborted') return;
  db.prepare("UPDATE route_lobbies SET state='aborted' WHERE id=?").run(row.id);
  if (row.epoch) db.prepare('DELETE FROM starts WHERE id IN (?,?)').run(row.hostTicket,row.guestTicket);
  row.state = 'aborted';
}
function expired(row, now) {
  return (!row.hostMs && row.hostSeen < now-timeout) ||
    (row.guest && !row.guestMs && row.guestSeen < now-timeout) ||
    now > (row.epoch ? row.epoch + 14400000 : row.created + 3600000);
}
function participants(db, user, id) {
  check(user && typeof id === 'string');
  const row = db.prepare('SELECT * FROM route_lobbies WHERE id=? AND (host=? OR guest=?)').get(id,user,user);
  check(row);
  return row;
}
function snapshot(db, row, user, now) {
  const host = user === row.host;
  const rival = host ? row.guest : row.host;
  if (rival && blocked(db,user,rival)) {
    cancel(db,row);
    return { lobby:row.id, state:'aborted', serverNow:now };
  }
  const state = row.state === 'started' ? (now < row.epoch ? 'countdown' : 'running') : row.state;
  const view = {
    lobby:row.id, state, serverNow:now, routeId:row.route,
    opponent:rival ? db.prepare('SELECT name FROM users WHERE id=?').get(rival)?.name : null,
    ready:Boolean(host ? row.hostReady : row.guestReady),
    opponentReady:Boolean(host ? row.guestReady : row.hostReady),
  };
  // A returning finisher may know that their own upload succeeded.
  // Never send the other runner's finish state or time while still racing.
  if (state === 'running' && (host ? row.hostMs : row.guestMs)) view.finished = true;
  if (state === 'countdown') {
    view.epoch = row.epoch;
    view.ticket = host ? row.hostTicket : row.guestTicket;
  }
  if (state === 'completed') view.opponentMs = host ? row.guestMs : row.hostMs;
  return view;
}
function request(db, user, action, data, now) {
  check(user && db.prepare('SELECT 1 FROM users WHERE id=?').get(user));
  const active = db.prepare("SELECT * FROM route_lobbies WHERE state IN ('waiting','started') AND (host=? OR guest=?)")
    .all(user,user).find(row => {
      if (expired(row,now) || (row.guest && blocked(db,row.host,row.guest))) {
        cancel(db,row);
        return false;
      }
      return true;
    });
  if (action === 'lobby.list' || action === 'lobby.create') {
    check(typeof data.routeId === 'string' &&
      db.prepare('SELECT 1 FROM routes WHERE id=? AND public=1').get(data.routeId), 'Nur für öffentliche Strecken.');
    if (action === 'lobby.list') {
      const open = db.prepare(`SELECT l.id AS lobby,u.name AS host FROM route_lobbies l
        JOIN users u ON u.id=l.host WHERE l.route=? AND l.state='waiting' AND l.guest IS NULL
        AND l.host<>? AND l.hostSeen>=? AND l.created>=?
        AND NOT EXISTS(SELECT 1 FROM sr_blocks WHERE (actor=? AND target=l.host) OR (actor=l.host AND target=?))
        ORDER BY l.created DESC LIMIT 50`).all(data.routeId,user,now-timeout,now-3600000,user,user);
      return { open, active:active ? snapshot(db,active,user,now) : null };
    }
    check(!active, 'Du bist schon in einem Streckenduell.');
    const id = randomUUID();
    db.prepare(`INSERT INTO route_lobbies(id,route,host,created,state,hostSeen)
      VALUES(?,?,?,?,'waiting',?)`).run(id,data.routeId,user,now,now);
    return snapshot(db,participants(db,user,id),user,now);
  }
  if (action === 'lobby.join') {
    check(!active && typeof data.lobby === 'string');
    const row = db.prepare(`SELECT l.* FROM route_lobbies l JOIN routes r ON r.id=l.route
      WHERE l.id=? AND l.state='waiting' AND l.guest IS NULL AND r.public=1`).get(data.lobby);
    check(row && row.host !== user && !expired(row,now) && !blocked(db,user,row.host));
    db.prepare('UPDATE route_lobbies SET guest=?,guestSeen=? WHERE id=?').run(user,now,row.id);
    return snapshot(db,participants(db,user,row.id),user,now);
  }
  const row = participants(db,user,data.lobby);
  const side = row.host === user ? 'host' : 'guest';
  if (action === 'lobby.abort') {
    // The finish may have committed even if the caller lost its reply.
    // A finisher's late cleanup must not revoke the other runner's ticket.
    if (!row[side+'Ms']) cancel(db,row);
  } else if (action === 'lobby.status' || action === 'lobby.ready') {
    if (row.state === 'waiting' || row.state === 'started') {
      db.prepare(`UPDATE route_lobbies SET ${side}Seen=? WHERE id=?`).run(now,row.id);
      if (action === 'lobby.ready' && row.state === 'waiting') {
        check(row.guest, 'Warte auf einen zweiten Runner.');
        db.prepare(`UPDATE route_lobbies SET ${side}Ready=1 WHERE id=?`).run(row.id);
        if (row[side === 'host' ? 'guestReady' : 'hostReady']) {
          const epoch = now+10000, a = randomUUID(), b = randomUUID();
          const start = db.prepare('INSERT INTO starts(id,owner,route,created) VALUES(?,?,?,?)');
          start.run(a,row.host,row.route,epoch);
          start.run(b,row.guest,row.route,epoch);
          db.prepare("UPDATE route_lobbies SET state='started',epoch=?,hostTicket=?,guestTicket=? WHERE id=?")
            .run(epoch,a,b,row.id);
        }
      }
    }
  } else throw Error('Unbekannte Duellaktion.');
  return snapshot(db,participants(db,user,row.id),user,now);
}

export function lobby(db, userId, action, data) {
  init(db);
  db.exec('SAVEPOINT route_lobby');
  try {
    const response = request(db,userId,action,data,Date.now());
    db.exec('RELEASE route_lobby');
    return response;
  } catch (e) {
    db.exec('ROLLBACK TO route_lobby; RELEASE route_lobby');
    throw e;
  }
}
export function isLobbyTicket(db, ticket) {
  init(db);
  return !!db.prepare('SELECT 1 FROM route_lobbies WHERE hostTicket=? OR guestTicket=?').get(ticket,ticket);
}

// Called in routes.finish's transaction AFTER validating and inserting the run.
// A first finish does not expose a comparison. Only two validated rows do.
export function confirmRouteFinish(db, userId, lobbyId, ticket, ms) {
  const row = participants(db,userId,lobbyId);
  const side = row.host === userId ? 'host' : 'guest';
  const now = Date.now();
  check(row.state === 'started' && !expired(row,now) && !blocked(db,row.host,row.guest) &&
    row[side+'Ticket'] === ticket && !row[side+'Ms'] && Number.isSafeInteger(ms) && ms > 0 &&
    now >= row.epoch + ms && now <= row.epoch + ms + 60000, 'Start oder Duell nicht bestätigt.');
  check(db.prepare('SELECT 1 FROM runs WHERE id=? AND user_id=? AND route_id=? AND ms=?')
    .get(ticket,userId,row.route,ms), 'Ergebnis fehlt.');
  const state = row[side === 'host' ? 'guestMs' : 'hostMs'] ? 'completed' : 'started';
  db.prepare(`UPDATE route_lobbies SET ${side}Ms=?,state=? WHERE id=?`).run(ms,state,row.id);
  return snapshot(db,participants(db,userId,row.id),userId,now);
}

// Called from the owner's visibility transaction. Already submitted personal
// times stay in history. Active participants must not race a withdrawn route.
export function withdrawRoute(db,routeId) {
  init(db);
  for(const row of db.prepare("SELECT * FROM route_lobbies WHERE route=? AND state IN ('waiting','started')").all(routeId))cancel(db,row);
  db.prepare('DELETE FROM starts WHERE route=?').run(routeId);
}
