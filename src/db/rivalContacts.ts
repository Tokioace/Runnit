import type { SupabaseClient } from '@supabase/supabase-js';
import { createAuthSessionLifetime, matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

export type RivalState = 'available'|'outgoing'|'incoming'|'accepted'|'blocked';
export type RivalMutation = 'request'|'accept'|'decline'|'remove'|'block'|'unblock';
export type RivalAction = 'list'|RivalMutation;
export type RivalContact = Readonly<{id:string; name:string; state:RivalState; version:string|null}>;
type Scope = {userId:string; session:AbortSignal; signal:AbortSignal};

const actions:Record<RivalState,readonly RivalMutation[]> = {
  available:['request','block'], outgoing:['remove','block'], incoming:['accept','decline','block'],
  accepted:['remove','block'], blocked:['unblock'],
};
export function allowedRivalActions(state:RivalState):readonly RivalMutation[] {
  return [...actions[state]];
}
const nextState:Record<RivalMutation,RivalState> = {
  request:'outgoing', accept:'accepted', decline:'available', remove:'available', block:'blocked', unblock:'available',
};

export class RivalContactsUnavailable extends Error {
  constructor() {
    super('Kontakte sind für dieses Konto noch nicht verfügbar.');
    this.name = 'RivalContactsUnavailable';
  }
}

const failed = () => new Error('Kontaktstatus nicht bestätigt. Bitte lade die Liste erneut.');
const uuid = (id:unknown):id is string => typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
function decode(data:unknown, userId:string):RivalContact[] {
  if (!data || typeof data!=='object' || Array.isArray(data) ||
      Object.keys(data).sort().join(',')!=='contacts,ok' ||
      !('ok' in data) || data.ok!==true || !('contacts' in data) || !Array.isArray(data.contacts)) throw failed();
  const ids = new Set<string>();
  return data.contacts.map((entry:unknown) => {
    if (!entry || typeof entry!=='object' || Array.isArray(entry) ||
        Object.keys(entry).sort().join(',')!=='id,name,state,version') throw failed();
    const {id,name,state,version} = entry as RivalContact;
    if (!uuid(id) || id===userId || ids.has(id) || typeof name!=='string' ||
        typeof state!=='string' || !Object.prototype.hasOwnProperty.call(actions,state) ||
        (version===null ? state!=='available' : !uuid(version) || version[14]!=='4' || !'89ab'.includes(version[19])))
      throw failed();
    ids.add(id);
    // Keep contact controls usable even if an old nickname cannot be shown.
    const safeName = name.trim() && name===name.trim() && [...name].length<=24 &&
      !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069@]/.test(name) ? name : 'Runner';
    return Object.freeze({id,name:safeName,state,version});
  });
}

// Keep only weak references to the most recent decoded contacts, no bearer,
// names or contact IDs in persistent storage. The database enforces its own
// access and version checks. Never construct a peer from a URL or typed ID.
type SessionState = {
  userId:string;
  client:SupabaseClient;
  auth:ReturnType<typeof createAuthSessionLifetime>;
  identity?:AbortSignal;
  pending?:AbortController;
  latest?:WeakSet<RivalContact>;
};
const sessions = new WeakMap<AbortSignal, SessionState>();

// Cross-feature invitations must refer to an accepted object from the latest
// contact read on this login. The server separately verifies the relationship.
export function isCurrentRivalContact(client:SupabaseClient,{userId,session,signal}:Scope,
  peer:RivalContact,active?:Parameters<SessionState['auth']['update']>[0]):boolean {
  const state=sessions.get(session);
  if(!state || session.aborted || !signal || signal.aborted || state.pending ||
      state.client!==client || state.userId!==userId || !state.identity || state.identity.aborted ||
      peer?.state!=='accepted' || !state.latest?.has(peer))return false;
  return active===undefined || state.auth.update(active)===state.identity;
}

export async function rivalContacts(
  client:SupabaseClient, {userId,session,signal}:Scope, action:RivalAction='list', peer?:RivalContact,
):Promise<RivalContact[]> {
  if (!session || session.aborted || !signal || signal.aborted || !uuid(userId)) throw failed();
  const state:SessionState = sessions.get(session) ?? {userId,client,auth:createAuthSessionLifetime()};
  sessions.set(session,state);
  if (state.userId!==userId || state.client!==client || state.identity?.aborted ||
      (state.pending && !state.pending.signal.aborted)) throw failed();
  if (action==='list' && peer!==undefined) throw failed();
  if (action!=='list' && (!peer || !state.latest?.has(peer) || !allowedRivalActions(peer.state).includes(action))) throw failed();

  const operation = new AbortController();
  const cancel = () => operation.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  state.pending = operation;
  // A stale action or lost response invalidates the snapshot. Only an
  // explicit list can restore it. Never replay a mutation on timeout.
  state.latest = undefined;
  try {
    const contacts = await withRequestDeadline(async request => {
      async function current() {
        const {data,error} = await client.auth.getSession();
        const active = data.session;
        if (request.aborted || error || active?.user?.id!==userId ||
            typeof active.expires_at!=='number' || !Number.isFinite(active.expires_at) || active.expires_at*1000<=Date.now()) throw failed();
        const identity = state.auth.update(active);
        if (!identity || !matchesRaceSession(session,active) || (state.identity && identity!==state.identity)) throw failed();
        state.identity = identity;
        return active.access_token;
      }
      const token = await current();
      if (request.aborted) throw failed();
      const verified = await client.auth.getUser(token);
      if (request.aborted || verified.error || verified.data.user?.id!==userId) throw failed();
      if (token!==await current() || request.aborted) throw failed();
      // The SDK may reacquire a different session while awaiting its lock.
      // Pin the bearer Auth actually verified for this invocation.
      const {data,status,error} = await client.rpc('rival_contacts',{
        p_user_id:userId, p_action:action, p_peer_id:peer?.id ?? null, p_version:peer?.version ?? null,
      }).setHeader('Authorization','Bearer '+token).abortSignal(request);
      if (request.aborted || token!==await current()) throw failed();
      if (status===404 && data===null && error?.code==='PGRST202' &&
          error.message==='Could not find the function public.rival_contacts(p_action, p_peer_id, p_user_id, p_version) in the schema cache')
        throw new RivalContactsUnavailable();
      if (status!==200 || error!==null) throw failed();
      const rows = decode(data,userId);
      if (action!=='list' && peer) {
        const updated = rows.find(row=>row.id===peer.id);
        if (!updated || updated.state!==nextState[action] || !updated.version || updated.version===peer.version)
          throw failed();
      }
      return rows;
    },undefined,operation.signal);
    if (operation.signal.aborted || state.pending!==operation) throw failed();
    state.latest = new WeakSet(contacts);
    return contacts;
  } catch (error) {
    if (error instanceof RivalContactsUnavailable && !operation.signal.aborted) throw error;
    throw failed();
  } finally {
    if (state.pending===operation) state.pending = undefined;
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}
