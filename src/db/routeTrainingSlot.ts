import type { SupabaseClient } from '@supabase/supabase-js';
import { duelWriteAccess } from '../lib/duelWriteAccess.ts';
import { duelClockDiscontinuous } from '../lib/duelClock.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

const renewalMs = 15_000;
const marginMs = 5_000;
const deadlineMs = 10_000;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
type Action = 'probe'|'claim'|'renew'|'release';
export type RouteTrainingSlot = Readonly<{ valid():boolean; release():Promise<void> }>;
export class RouteTrainingUnavailable extends Error {}
const unavailable = () => new Error('Trainingsplatz nicht bestätigt.');

async function routeBearer(client: SupabaseClient, userId: string, session: AbortSignal, request: AbortSignal) {
  const {data,error} = await client.auth.getSession();
  const access = duelWriteAccess(session,userId,data.session);
  if (request.aborted || error || !access || !('token' in access)) throw unavailable();
  return access.token;
}

/** Check open races in either role, or a specific recovery hint in any state.
 * An empty read cannot retire the hint or substitute for a confirmed claim. */
export async function hasRouteDuel(
  client: SupabaseClient, userId: string, session: AbortSignal, signal: AbortSignal, hint?: string,
): Promise<boolean> {
  if (!uuid.test(userId) || (hint !== undefined && !uuid.test(hint)) || session.aborted) throw unavailable();
  return withRequestDeadline(async request => {
    const token = await routeBearer(client,userId,session,request);
    const participant = `host_user_id.eq.${userId},challenger_user_id.eq.${userId}`;
    const query = client.from('duels').select('id',{count:'exact'});
    const scoped = hint ? query.eq('id',hint).or(participant) : query.or(participant).in('status',['open','matched']);
    const {error,status,data,count} = await scoped.limit(1).setHeader('Authorization','Bearer '+token).abortSignal(request);
    await routeBearer(client,userId,session,request);
    if (error !== null || (status !== 200 && status !== 206) || !Array.isArray(data)) throw unavailable();
    if (data.length) return true;
    // postgrest-js normalizes HTTP 404 with an array body to 200 and [].
    // Only a successful response carries the requested zero count.
    if (status !== 200 || count !== 0) throw unavailable();
    return false;
  },15000,signal);
}

function confirm(action: Action, expected: number|null, data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).sort().join(',') !== 'generation,ok,ttl_ms') throw unavailable();
  const {ok,generation,ttl_ms} = data as Record<string,unknown>;
  if (ok !== true || typeof generation !== 'number' || !Number.isInteger(generation) ||
      generation < 1 || generation > 2147483647 || (action !== 'probe' && generation !== expected) ||
      typeof ttl_ms !== 'number' || !Number.isInteger(ttl_ms) ||
      (action === 'probe' || action === 'release' ? ttl_ms !== 0 : ttl_ms < 1 || ttl_ms > 60_000))
    throw unavailable();
  return {generation, ttl_ms};
}

/** The caller aborts this attempt on logout, page retirement or cancellation.
 * Check valid() synchronously before every observation, including the finish.
 * release() retires locally immediately. Network cleanup is best effort only.
 */
export async function acquireRouteTrainingSlot(
  supabase: SupabaseClient, userId: string, session: AbortSignal, signal: AbortSignal, onLost: () => void,
): Promise<RouteTrainingSlot> {
  if (typeof userId !== 'string' || !uuid.test(userId) || !session || session.aborted || !signal || signal.aborted ||
      typeof onLost !== 'function') throw unavailable();
  const attempt = crypto.randomUUID();
  if (!uuid.test(attempt) || attempt[14] !== '4' || !'89ab'.includes(attempt[19])) throw unavailable();
  const operation = new AbortController();
  const epoch = Date.now()-performance.now();
  let last = 0;
  let expires = 0;
  let generation: number|null = null;
  let renewTimer: ReturnType<typeof setTimeout>;
  let expireTimer: ReturnType<typeof setTimeout>;
  let cleanup: (() => Promise<unknown>)|undefined;
  let released: Promise<void>|undefined;

  function now() {
    const mono = performance.now();
    if (mono < last || duelClockDiscontinuous(epoch,Date.now(),mono)) throw unavailable();
    return last = mono;
  }

  const bearer = (request: AbortSignal) => routeBearer(supabase,userId,session,request);

  async function send(action: Action, token: string, request: AbortSignal) {
    const expected = action === 'probe' ? null : generation;
    // The SDK may reread a different account while preparing its request.
    // Pin the bearer of this particular attempt, including cleanup after abort.
    const {data, status, error} = await supabase.rpc('route_training_slot', {
      p_user_id:userId, p_action:action, p_attempt_id:action === 'probe' ? null : attempt, p_generation:expected,
    }).setHeader('Authorization','Bearer '+token).abortSignal(request);
    // A missing entry point is distinct from a refused reservation or an
    // outage. Never downgrade an active reservation to a preview.
    if (!request.aborted && action === 'probe' && status === 404 && data === null &&
        error?.code === 'PGRST202' && error.message ===
          'Could not find the function public.route_training_slot(p_action, p_attempt_id, p_generation, p_user_id) in the schema cache') {
      await bearer(request);
      throw new RouteTrainingUnavailable();
    }
    if (request.aborted || status !== 200 || error !== null) throw unavailable();
    return confirm(action,expected,data);
  }

  function release():Promise<void> {
    if (released) return released;
    const finish = cleanup;
    cleanup = undefined;
    released = Promise.resolve().then(finish).then(()=>{},()=>{});
    signal.removeEventListener('abort',release);
    session.removeEventListener('abort',release);
    clearTimeout(renewTimer);
    clearTimeout(expireTimer);
    operation.abort();
    return released;
  }
  function lost() {
    if (released) return;
    void release();
    if (!signal.aborted && !session.aborted) onLost();
  }
  function valid() {
    if (released || signal.aborted || session.aborted) return false;
    try {
      if (now() < expires) return true;
    } catch { /* Treat a clock discontinuity as loss even if the timer slept. */ }
    lost();
    return false;
  }

  async function extend(action: 'claim'|'renew') {
    const sent = now();
    const answer = await withRequestDeadline(async request => {
      let token = await bearer(request);
      if (request.aborted || (action === 'renew' && !valid())) throw unavailable();
      // Even if the response is lost, release this exact pair. The server
      // fences late claims against an earlier release of the same generation.
      cleanup = () => withRequestDeadline(s=>send('release',token,s),deadlineMs);
      const result = await send(action,token,request);
      // A refresh while awaiting the reply can retire the original token.
      // Keep cleanup bound to the latest verified token of this login only.
      token = await bearer(request);
      return result;
    }, deadlineMs, operation.signal);
    const received = now();
    const until = sent+answer.ttl_ms-marginMs;
    if (released || signal.aborted || session.aborted || received-sent >= deadlineMs || until <= received ||
        (action === 'renew' && received >= expires)) throw unavailable();
    expires = until;
    clearTimeout(expireTimer);
    expireTimer = setTimeout(lost,Math.ceil(expires-received));
    renewTimer = setTimeout(() => {
      if (valid()) void extend('renew').catch(lost);
    }, Math.ceil(sent+renewalMs-received));
  }

  signal.addEventListener('abort',release,{once:true});
  session.addEventListener('abort',release,{once:true});
  try {
    const probe = await withRequestDeadline(async request => {
      const token = await bearer(request);
      if (request.aborted) throw unavailable();
      return send('probe',token,request);
    }, deadlineMs, operation.signal);
    generation = probe.generation;
    await extend('claim');
    return Object.freeze({valid,release});
  } catch (error) {
    void release();
    if (error instanceof RouteTrainingUnavailable && !signal.aborted && !session.aborted) throw error;
    throw unavailable();
  }
}
