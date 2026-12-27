import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

const app = resolve(process.env.STREET_QA_APP ?? process.cwd())
const { database, handler } = await import(pathToFileURL(resolve(app, 'server/street.mjs')).href)
const password = 'Synthetic-Test-Only'
const guest = { id: 'guest' }
const points = [[0, 0], [0.001, 0]]

// Optional in-process coverage for offline builders without a listening socket.
// The normal gate still exercises the packaged API over real loopback HTTP.
function inProcess(api) {
  const origin = 'http://runner.invalid'
  async function request(url, options) {
    const address = new URL(url)
    assert.equal(address.origin, origin)
    const req = Object.assign(Readable.from([Buffer.from(options.body)]), {
      url: address.pathname + address.search, method: options.method,
      headers: {host: address.host, ...options.headers},
    })
    const headers = new Headers()
    let response
    await api(req, {
      statusCode: 200,
      setHeader(name, value) { headers.set(name, value) },
      end(body) {
        assert.equal(response, undefined)
        response = new Response(body, {status: this.statusCode, headers})
      },
    }, () => assert.fail('Unexpected API path'))
    assert.ok(response)
    return response
  }
  return {origin, request}
}

async function loopback(t, api) {
  const server = createServer((req, res) => api(req, res, () => {
    res.statusCode = 404
    res.end()
  }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    return new Promise(resolve => server.close(resolve))
  })
  return {origin: 'http://127.0.0.1:' + server.address().port, request: fetch}
}

async function fixture(t) {
  const db = database()
  const api = handler(db)
  const direct = process.env.STREET_QA_IN_PROCESS === '1'
  if (direct) t.diagnostic('In-process API only. HTTP transport not exercised.')
  const {origin, request} = direct ? inProcess(api) : await loopback(t, api)
  t.after(() => db.close())

  async function ask(account, action, data = {}, status = 200, headers = {}) {
    const response = await request(origin + '/api/street', {
      method: 'POST',
      headers: {
        origin,
        'content-type': 'application/json',
        'x-runner': account.id,
        ...(account.cookie ? { cookie: account.cookie } : {}),
        ...headers,
      },
      body: JSON.stringify({ action, data }),
      redirect: 'error',
    })
    const body = await response.json()
    assert.equal(response.status, status, action + ': ' + JSON.stringify(body))
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return { body, cookie: response.headers.get('set-cookie') }
  }

  async function register(name) {
    const { body, cookie } = await ask(guest, 'register', { name, password })
    assert.match(cookie, /^street=[a-f0-9]{64}; HttpOnly; SameSite=Strict; Path=\/api; Max-Age=86400$/)
    return { ...body, cookie: cookie.split(';')[0] }
  }

  return { ask, register, db }
}

test('sessions are cookie-bound, origin-checked and revoked by logout', async t => {
  const { ask, register } = await fixture(t)
  const runner = await register('QA Alpha')
  await ask(guest, 'register', { name: 'qa alpha', password }, 400)
  await ask(guest, 'login', { name: runner.name, password: 'Bad-Test-Password' }, 400)
  await ask(runner, 'summary', {}, 403, { origin: 'https://other.invalid' })
  await ask(runner, 'summary', {}, 403, { 'sec-fetch-site': 'cross-site' })
  await ask({ id: runner.id }, 'summary', {}, 401)
  const result = await ask({ ...runner, id: 'guest' }, 'session')
  assert.deepEqual(result.body, { id: runner.id, name: runner.name })
  await ask(runner, 'logout')
  await ask(runner, 'summary', {}, 401)
  assert.equal((await ask(runner, 'session')).body, null)
})

test('private routes and saved runs are visible only to their owner', async t => {
  const { ask, register } = await fixture(t)
  const owner = await register('QA Alpha')
  const other = await register('QA Bravo')
  const route = (await ask(owner, 'routes.save', { name: 'Private QA', points })).body
  const publicRoute = (await ask(owner, 'routes.save', { name: 'Public QA', points, public: true })).body
  assert.deepEqual((await ask(other, 'routes.list')).body.map(item => item.id), [publicRoute.id])
  assert.deepEqual((await ask(guest, 'routes.list')).body.map(item => item.id), [publicRoute.id])
  await ask(other, 'routes.detail', route, 400)
  await ask(other, 'routes.start', route, 400)
  await ask(other, 'routes.save', { name: 'Other QA', points, parent: publicRoute.id }, 400)
  assert.equal((await ask(owner, 'routes.detail', route)).body.id, route.id)
  assert.ok((await ask(owner, 'routes.start', route)).body.id)
  const version = (await ask(owner, 'routes.save', { name: 'QA Version', points, parent: route.id })).body
  assert.notEqual(route.id, version.id)
  assert.equal((await ask(owner, 'routes.detail', version)).body.parent, route.id)
  assert.deepEqual((await ask(owner, 'routes.detail', version)).body.history, [])
  const recordedRun = {
    id: 'qa-synthetic-run',
    user_id: owner.id,
    target_distance_m: 60,
    elapsed_ms: 10000,
    run_state: 'finished',
  }
  await ask(owner, 'sprint', { path: 'ghost_run_sessions', method: 'POST', body: recordedRun })
  await ask(owner, 'run.save', { id: recordedRun.id, ms: 10000, distance: 60, mode: 'solo' })
  await ask(other, 'run.read', { id: recordedRun.id }, 404)
  assert.deepEqual((await ask(other, 'summary')).body.runs, [])
  assert.deepEqual((await ask(guest, 'summary')).body.runs, [])
  assert.equal((await ask(owner, 'run.read', { id: recordedRun.id })).body.eligible, 0)
  assert.deepEqual((await ask(other, 'sprint', { path: 'ghost_run_sessions' })).body, [])
})

test('crew route picker keeps an older public selection within 200 public summaries', async t => {
  const { ask, register, db } = await fixture(t)
  const me = await register('QA Alpha')
  const other = await register('QA Bravo')
  const old = (await ask(other, 'routes.save', { name: 'Old loop', points, public: true })).body
  const list = async data => (await ask(me, 'routes.list', data)).body
  const share = selected => list({ forShare: true, selected })
  const [{ meters }] = await list()
  const insert = db.prepare('INSERT INTO routes(id,owner,name,public,meters,points) VALUES(?,?,?,1,?,?)')
  const newest = Array.from({ length: 200 }, (_, i) => {
    const id = 'loop-' + i
    insert.run(id, i % 2 ? me.id : other.id, id, meters, JSON.stringify(points))
    return { id, name: id, meters, public: 1 }
  }).reverse()
  const mine = (await ask(me, 'routes.save', { name: 'My private route', points })).body
  const theirs = (await ask(other, 'routes.save', { name: 'Other private route', points })).body
  for (const selected of [undefined, mine.id, theirs.id]) {
    assert.deepEqual(await share(selected), newest)
  }
  const picked = await share(old.id)
  assert.equal(picked.length, 200)
  assert.deepEqual(picked.filter(r => r.id === old.id), [{ id: old.id, name: 'Old loop', meters, public: 1 }])
  assert.deepEqual(picked.filter(r => r.id !== old.id), newest.slice(0, 199))

  const normal = await list()
  assert.deepEqual(normal[0], { id: mine.id, name: 'My private route', meters, public: 0, mine: 1, points: JSON.stringify(points) })
  assert.deepEqual(normal.slice(1).map(r => r.id), newest.slice(0, 199).map(r => r.id))
})

test('crew invitations and race plans honor membership and authorship', async t => {
  const { ask, register } = await fixture(t)
  const organizer = await register('QA Alpha')
  const member = await register('QA Bravo')
  const outsider = await register('QA Charlie')
  const room = (await ask(organizer, 'social.create', { title: 'QA Crew' })).body.id
  await ask(organizer, 'social.invite', { room, id: member.id })
  await ask(member, 'social.thread', { room }, 400)
  await ask(member, 'social.accept', { room })
  await ask(member, 'social.invite', { room, id: outsider.id }, 400)
  const times = [Date.now() + 300000]
  const plan = { room, kind: 'plan', nonce: 'qa-proposal', times, distance: 60 }
  await ask(organizer, 'social.send', { ...plan, distance: 75 }, 400)
  await ask(organizer, 'social.send', { ...plan, times: [Date.now() - 300000] }, 400)
  const { id: post } = (await ask(organizer, 'social.send', plan)).body
  await ask(outsider, 'social.vote', { room, post, choice: 0 }, 400)
  await ask(member, 'social.cancel', { room, post }, 400)
  await ask(member, 'social.vote', { room, post, choice: 0 })
  assert.equal((await ask(organizer, 'social.thread', { room })).body.posts[0].votes[0].id, member.id)
  await ask(organizer, 'social.cancel', { room, post })
  await ask(member, 'social.vote', { room, post, choice: 0 }, 400)
  await ask(organizer, 'social.kick', { room, id: member.id })
  await ask(member, 'social.thread', { room }, 400)
})

test('community profiles keep details private unless opted in', async t => {
  const { ask, register } = await fixture(t)
  const owner = await register('QA Alpha')
  const other = await register('QA Bravo')
  const settings = { accepts: true, notices: true, city: 'Test City', country: 'Test Country' }
  await ask(owner, 'social.settings', { ...settings, listed: false })
  const query = { id: owner.id }
  assert.deepEqual((await ask(other, 'social.profile', query)).body, {
    id: owner.id, name: owner.name, private: true,
  })
  await ask(owner, 'social.settings', { ...settings, listed: true })
  assert.equal((await ask(other, 'social.profile', query)).body.city, settings.city)
  await ask(owner, 'social.block', { id: other.id })
  await ask(other, 'social.profile', query, 400)
})

test('a 60 m duel opens, joins, schedules one start and retires on abort', async t => {
  const { ask, register } = await fixture(t)
  const host = await register('QA Alpha')
  const challenger = await register('QA Bravo')
  const spectator = await register('QA Charlie')
  const sprint = (account, path, body, status = 200) =>
    ask(account, 'sprint', { path, method: 'POST', body }, status)
  const location = 'SRID=4326;POINT(0 10)'
  const { body: [open] } = await sprint(host, 'duels', {
    host_user_id: host.id, target_distance_m: 60, location,
  })
  assert.equal(open.status, 'open')
  assert.deepEqual((await sprint(challenger, 'rpc/get_duels_nearby', { lng: 0, lat: 10 })).body, [open])
  const { body: matched } = await sprint(challenger, 'rpc/join_duel', { p_duel_id: open.id })
  assert.equal(matched.status, 'matched')
  assert.equal(matched.location, null)
  await sprint(spectator, 'rpc/get_duel_results', { p_duel_id: open.id }, 400)
  assert.deepEqual((await ask(spectator, 'sprint', { path: 'duels' })).body, [])
  const { body: waiting } = await sprint(host, 'rpc/ready_for_duel', { p_duel_id: open.id })
  assert.equal(waiting.host_ready, true)
  assert.equal(waiting.start_at, null)
  const { body: ready } = await sprint(challenger, 'rpc/ready_for_duel', { p_duel_id: open.id })
  assert.equal(ready.challenger_ready, true)
  assert.ok(Date.parse(ready.start_at) > Date.now())
  const { body: repeated } = await sprint(host, 'rpc/ready_for_duel', { p_duel_id: open.id })
  assert.equal(repeated.start_at, ready.start_at)
  const { body: aborted } = await sprint(host, 'rpc/abort_duel', { p_duel_id: open.id })
  assert.equal(aborted.status, 'abandoned')
  assert.deepEqual((await sprint(challenger, 'rpc/get_duel_results', { p_duel_id: open.id })).body, [])
})

test('duel history and finish review require a complete pair and current social permission', async t => {
  const { ask, register, db } = await fixture(t)
  const host = await register('QA Host')
  const peer = await register('QA Peer')
  const spectator = await register('QA Spectator')
  const sprint = (account, path, body) => ask(account, 'sprint', { path, method: 'POST', body })
  const { body: [{ id: duelId }] } = await sprint(host, 'duels', {
    host_user_id: host.id, target_distance_m: 60, location: 'SRID=4326;POINT(0 10)',
  })
  const rpc = (who, action, fields) => sprint(who, 'rpc/' + action, { p_duel_id: duelId, ...fields })
  await rpc(peer, 'join_duel')
  await rpc(host, 'ready_for_duel')
  await rpc(peer, 'ready_for_duel')
  // Move only this fixture's start into the past so both submissions can finish.
  db.prepare("UPDATE matches SET payload=json_set(payload,'$.start_at',?) WHERE id=?")
    .run(new Date(Date.now() - 15000).toISOString(), duelId)
  const evidence = ms => ({
    duelId, distance: 60, ms,
    points: Array.from({ length: 5 }, (_, i) => ({ ms: ms * i / 4, m: i * 15 })),
  })
  await rpc(host, 'submit_duel_result', { p_time_ms: 8000 })
  await ask(host, 'run.save', evidence(8000))
  const ownId = (await ask(host, 'summary')).body.runs[0].id
  const inspect = async (viewer, id, opponentMs, rival) => {
    const { body: read } = await ask(viewer, 'run.read', { id })
    const { body: review } = await ask(viewer, 'run.review', { duelId })
    for (const result of [read, review]) {
      assert.equal(result.opponentMs, opponentMs)
      assert.deepEqual(result.rival, rival)
    }
    return { read, review }
  }
  await inspect(host, ownId)
  await rpc(peer, 'submit_duel_result', { p_time_ms: 9000 })
  await inspect(host, ownId)
  await ask(peer, 'run.save', evidence(9000))
  const peerId = (await ask(peer, 'summary')).body.runs[0].id
  await ask(spectator, 'run.read', { id: ownId }, 404)
  await ask(peer, 'run.read', { id: ownId }, 404)
  await ask(guest, 'run.read', { id: ownId }, 401)
  await ask(spectator, 'run.review', { duelId }, 400)
  const own = await inspect(host, ownId, 9000)
  assert.deepEqual(own.read.points, evidence(8000).points)
  for (const secret of [peer.id,peer.name,peerId]) assert.ok(!JSON.stringify(own).includes(secret))
  assert.deepEqual(own.review, { complete: true, pb: null, opponentMs: 9000 })
  await inspect(peer, peerId, 8000)
  const prefs = (account, listed, accepts) => ask(account, 'social.settings',
    { listed, accepts, notices: false, city: '', country: '' })
  await prefs(peer, false, true)
  await inspect(host, ownId, 9000)
  await prefs(peer, true, false)
  await inspect(host, ownId, 9000)
  await prefs(peer, true, true)
  const rival = { id: peer.id, name: peer.name }
  const visible = await inspect(host, ownId, 9000, rival)
  assert.deepEqual(visible.read, { ...own.read, rival })
  assert.deepEqual(visible.review, { ...own.review, rival })
  assert.deepEqual((await ask(host, 'run.review', { id: ownId })).body, visible.review)
  const summary = (await ask(host, 'summary')).body.runs[0]
  assert.ok(!('opponentMs' in summary || 'rival' in summary))
  await inspect(peer, peerId, 8000)
  await prefs(host, true, true)
  await inspect(peer, peerId, 8000, { id: host.id, name: host.name })
  for (const [actor, target] of [[host, peer], [peer, host]]) {
    await ask(actor, 'social.block', { id: target.id })
    await inspect(host, ownId)
    await inspect(peer, peerId)
    await ask(actor, 'social.unblock', { id: target.id })
  }
  await inspect(host, ownId, 9000, rival)
  await prefs(peer, false, true)
  await inspect(host, ownId, 9000)
  await prefs(peer, true, true)
  // Corrupt, stale, mixed or incomplete evidence must not disclose a rival
  // even when an older eligibility flag remains set on the viewer's run.
  for (const [query, args] of [
    ["UPDATE matches SET payload=json_set(payload,'$.status','abandoned')", []],
    ["UPDATE matches SET payload=json_set(payload,'$.host_user_id',?)", [spectator.id]],
    ['UPDATE runs SET eligible=0 WHERE id=?', [peerId]],
    ['UPDATE runs SET distance=100 WHERE id=?', [peerId]],
    ["UPDATE runs SET points='[]' WHERE id=?", [peerId]],
    ["UPDATE runs SET points='malformed' WHERE id=?", [peerId]],
    ["UPDATE runs SET points=json_set(points,'$[#-1].ms',1) WHERE id=?", [peerId]],
    ["UPDATE runs SET route_id='private' WHERE id=?", [peerId]],
    ["UPDATE runs SET mode='solo' WHERE id=?", [peerId]],
    ['DELETE FROM runs WHERE id=?', [peerId]],
    ["INSERT INTO runs(id,user_id,duel_id,distance,ms,mode,eligible) VALUES('extra',?,?,60,9000,'duel',1)", [spectator.id, duelId]],
  ]) {
    db.exec('SAVEPOINT invalid_pair')
    db.prepare(query).run(...args)
    await inspect(host, ownId)
    db.exec('ROLLBACK TO invalid_pair; RELEASE invalid_pair')
  }
})

test('chat requests require acceptance, membership and unique sends', async t => {
  const { ask, register } = await fixture(t)
  const sender = await register('QA Alpha')
  const recipient = await register('QA Bravo')
  const outsider = await register('QA Charlie')
  const room = (await ask(sender, 'social.create', { peer: recipient.id })).body.id
  const message = { room, nonce: 'qa-once', kind: 'text', text: 'Synthetic QA' }
  await ask(sender, 'social.send', message, 400)
  await ask(recipient, 'social.thread', { room }, 400)
  await ask(outsider, 'social.accept', { room }, 400)
  const inbox = (await ask(recipient, 'social.inbox')).body
  assert.equal(inbox.invites[0].id, room)
  await ask(recipient, 'social.accept', { room })
  assert.deepEqual((await ask(sender, 'social.send', message)).body, (await ask(sender, 'social.send', message)).body)
  assert.equal((await ask(recipient, 'social.thread', { room })).body.posts.length, 1)
  await ask(outsider, 'social.thread', { room }, 400)
  await ask(recipient, 'social.block', { id: sender.id })
  await ask(sender, 'social.thread', { room }, 400)
  await ask(sender, 'social.create', { peer: recipient.id }, 400)
  assert.deepEqual((await ask(sender, 'social.inbox')).body.rooms, [])
  await ask(sender, 'social.lookup', { name: recipient.name }, 400)
})

test('authentication attempts have an application-wide limit', async t => {
  const { ask } = await fixture(t)
  for (let attempt = 0; attempt < 35; attempt++) {
    await ask(guest, 'login', { name: 'QA Alpha', password: '' }, 400)
  }
  await ask(guest, 'login', { name: 'QA Alpha', password }, 429)
})

test('outfits remain private, portable and independent of measurement data',async t=>{
  const {ask,register}=await fixture(t)
  const {initialLook}=await import(pathToFileURL(resolve(app,'src/street/motion/settings.ts')).href)
  const a=await register('QA First'), b=await register('QA Second')
  const {model,...legacy}=initialLook
  await ask(a,'outfit.save',{look:legacy})
  assert.deepEqual((await ask(a,'outfit.load',{})).body,initialLook)
  await ask(a,'outfit.save',{look:{...initialLook,model:1}})
  assert.equal((await ask(a,'outfit.load',{})).body.model,1)
  await ask(a,'outfit.save',{look:{...initialLook,model:-1}},400)
  await ask(a,'outfit.save',{look:{...initialLook,face:-2}},400)
  await ask(a,'outfit.save',{look:{...initialLook,ms:1},owner:b.id})
  assert.equal((await ask(b,'outfit.load',{owner:a.id})).body,null)
  const again=await ask(guest,'login',{name:a.name,password})
  const device={...again.body,cookie:again.cookie}
  assert.deepEqual((await ask(device,'outfit.load',{})).body,initialLook)
  await ask(device,'outfit.clear',{})
  assert.equal((await ask(a,'outfit.load',{})).body,null)
})
