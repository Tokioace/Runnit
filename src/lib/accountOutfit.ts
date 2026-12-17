import { confirmMutationIdentity } from './accountMutationGuard.ts';
import { matchesRaceSession } from './authSessionLifetime.ts';
import { choices, parseLook, type Look } from '../street/motion/settings.ts';
import { withRequestDeadline } from './requestDeadline.ts';
import type { SupabaseClientType } from './supabaseClient.ts';

type Auth = Pick<SupabaseClientType['auth'], 'getUser' | 'getSession'>;
type User = {id:string;user_metadata:unknown};
type Reply = {data:{user:User|null};error:unknown};
type Client = {
  getUser:(session:AbortSignal)=>Promise<Reply>;
  updateUser:(attributes:{data:Record<string,Look|null>},session:AbortSignal)=>Promise<Reply>;
};
type Scope = {
  userId: string;
  session: AbortSignal;
  signal: AbortSignal;
  beginAccountMutation: () => () => void;
};
const field = 'runnit_outfit_v1';
const keys = Object.keys(choices) as (keyof Look)[];
const busy = new WeakSet<AbortSignal>();

// Unlike a device preference, a corrupt backup must never silently become
// the default look. No thumbnails, profile fields or measurements travel here.
function checkedLook(raw: unknown): Look {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length)
    throw new Error('Invalid outfit');
  const clean = parseLook(raw);
  if (!keys.every(k => Object.prototype.hasOwnProperty.call(raw, k) && clean[k] === (raw as Look)[k]))
    throw new Error('Invalid outfit option');
  return clean;
}

function readBackup(metadata: unknown): Look | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Missing metadata');
  const raw = (metadata as Record<string, unknown>)[field];
  return raw == null ? null : checkedLook(raw);
}

// A fresh transport per action. Auth.updateUser obtains its bearer under a
// separate SDK lock, so another tab can switch users after getUser resolves.
// Verify the bearer with Auth, recheck storage, and send only that exact bearer.
// Never persist the token or write a stale response back to SDK session storage.
export function outfitTransport(auth:Auth, url:string, key:string, request:typeof fetch=fetch):Client {
  const endpoint=new URL('/auth/v1/user',url);
  if(endpoint.protocol!=='https:' || !key)throw new Error('Outfit service unavailable');
  let bearer:string|undefined;
  async function current(session:AbortSignal) {
    const {data,error}=await withRequestDeadline(()=>auth.getSession());
    if(error || !data.session?.access_token)throw new Error('Missing outfit session');
    // SDK storage may already reflect a second login for this same owner
    // before React receives the auth event, even on the first read.
    if(!matchesRaceSession(session,data.session))throw new Error('Outfit session changed');
    return data.session.access_token;
  }
  return {
    async getUser(session){
      const token=await current(session);
      if(bearer && bearer!==token)throw new Error('Outfit session changed');
      bearer=token;
      const reply=await auth.getUser(token);
      await current(session);
      return reply;
    },
    async updateUser(attributes,session){
      const token=bearer;
      if(!token || token!==await current(session))throw new Error('Outfit session changed');
      const body=JSON.stringify({data:attributes.data});
      const user:User=await withRequestDeadline(async signal=>{
        const response=await request(endpoint.href,{
          method:'PUT',body,signal,redirect:'error',credentials:'omit',cache:'no-store',
          headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
        });
        if(!response.ok)throw new Error('Outfit response unavailable');
        return response.json();
      });
      await current(session);
      return {data:{user},error:null};
    },
  };
}

export async function transferOutfit(client: Client, scope: Scope, action: 'save'|'load'|'clear', look: Look) {
  const { userId, session, signal } = scope;
  if (!userId || !session || session.aborted || signal.aborted || busy.has(session))
    throw new Error('Outfit transfer unavailable');
  const verify = scope.beginAccountMutation();
  const assertCurrent = () => {
    verify();
    if (session.aborted || signal.aborted) throw new Error('Outfit transfer cancelled');
  };
  busy.add(session);
  try {
    let current: unknown;
    async function read() {
      await confirmMutationIdentity(userId, assertCurrent, async () => {
        const { data, error } = await client.getUser(session);
        if (error || data.user?.id !== userId) return null;
        current = data.user.user_metadata;
        return data.user.id;
      });
      assertCurrent();
    }
    await read();
    assertCurrent();
    if (action === 'load') return readBackup(current);
    if (action !== 'save' && action !== 'clear') throw new Error('Invalid outfit action');
    const next = action === 'save' ? checkedLook(look) : null;
    // Recheck the screen lifetime at serialization, after the session check.
    // On an ambiguous response perform a readback only, never a second PUT.
    const result = await client.updateUser({
      get data() {
        assertCurrent();
        return { [field]: next };
      },
    },session).catch(() => null);
    assertCurrent();
    if (result?.data.user && result.data.user.id !== userId) throw new Error('Wrong outfit owner');
    if (!result || result.error || !result.data.user) {
      // A lost response may have committed. Verify once without rewriting.
      await read();
      assertCurrent();
    } else {
      current = result.data.user.user_metadata;
    }
    const saved = readBackup(current);
    if (next ? !saved || !keys.every(k => saved[k] === next[k]) : saved !== null)
      throw new Error('Outfit change unconfirmed');
    return saved;
  } finally {
    busy.delete(session);
  }
}
