import { withRequestDeadline } from './requestDeadline.ts';
import { createAuthSessionLifetime, matchesRaceSession } from './authSessionLifetime.ts';

type Permit = {
  action: 'update' | 'logout' | 'logout-local';
  id: string;
  session: AbortSignal;
  assertCurrent: () => void;
  used: boolean;
  observedStorage?: boolean;
};

type ReadSession = () => string | null | undefined | Promise<string | null | undefined>;

// The SDK may retry the same request after another window has signed out,
// rotated the token, or signed in again. Never call Auth inside its own lock.
// Keep only this request's login scope, never an extra stored credential.
async function bindRefresh(read: ReadSession | undefined, body: BodyInit | null | undefined) {
  if (!read) return {current: async () => true};
  const raw = await read();
  if (raw == null || typeof body !== 'string') return;
  const saved = JSON.parse(raw);
  const sent = JSON.parse(body)?.refresh_token;
  if (typeof sent !== 'string' || !sent || sent !== saved?.refresh_token) return;
  const session = createAuthSessionLifetime().update(saved);
  if (!session) return;
  return {session, current: async () => {
    const latest = await read();
    if (latest == null) return false;
    const stored = JSON.parse(latest);
    return stored?.refresh_token === sent && matchesRaceSession(session, stored);
  }};
}

// A proxy can answer with a 4xx even while the saved login remains valid.
// Supabase uses code on current responses and error_code on older ones
// (where code may instead be the numeric HTTP status).
function rejectsRefresh(status: number, data: unknown) {
  if (![400, 401, 403].includes(status) || !data || typeof data !== 'object') return false;
  const {code, error_code} = data as {code?: unknown; error_code?: unknown};
  if (typeof code === 'string' && error_code !== undefined && code !== error_code) return false;
  const reason = error_code ?? code;
  return typeof reason === 'string' && [
    'refresh_token_not_found', 'refresh_token_already_used', 'session_not_found',
    'session_expired', 'user_not_found', 'user_banned',
  ].includes(reason);
}

// auth-js 2.71 clears persistent storage on a non-retryable refresh error.
// It only classifies 502/503/504 as retryable HTTP responses. Let its own
// retry loop handle temporary failures, without returning a stale login.
function createSessionRefresh(request: typeof fetch, read?: ReadSession): typeof fetch {
  let retryAt = 0;
  const unavailable = () => new Response(null, { status: 503 });
  return (input, init) => {
    if (Date.now() < retryAt) return Promise.resolve(unavailable());
    const parent = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    // The SDK owns its session lock until this attempt settles. Bound both
    // headers and body, even if a suspended WebView ignores cancellation.
    // Retry stays with Auth. A timeout is never proof of a revoked login.
    return withRequestDeadline(async signal => {
      const bound = await bindRefresh(read, init?.body);
      if (!bound || signal.aborted || Date.now() < retryAt) return unavailable();
      const response = await request(input, { ...init, signal, redirect: 'error', cache: 'no-store' });
      if (signal.aborted) return unavailable();
      const status = response.status;
      if (status === 429 || status === 503) {
        if (!await bound.current() || signal.aborted) return unavailable();
        const after = response.headers.get('retry-after')?.trim();
        const now = Date.now();
        const until = !after ? NaN : /^\d+$/.test(after) ? now + Number(after) * 1000 : Date.parse(after);
        retryAt = Number.isFinite(until) ? Math.min(until, now + 300_000) : now + (status === 429 ? 1000 : 0);
      }
      if (status === 408 || status === 425 || status === 429 || status >= 500 ||
          response.redirected || (response.ok && status !== 200)) return unavailable();

      // Fetch resolves at headers. Wait for the entire body even on rejection:
      // a stale 400 could otherwise clear the replacement login during parsing.
      const bytes = await response.arrayBuffer();
      if (signal.aborted) return unavailable();
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!response.ok) {
        if (!rejectsRefresh(status, data)) return unavailable();
      } else {
        if (typeof data?.access_token !== 'string' || !data.access_token.trim() ||
            typeof data.refresh_token !== 'string' || !data.refresh_token.trim() ||
            typeof data.user?.id !== 'string' || !data.user.id.trim() ||
            !Number.isSafeInteger(data.expires_in) || data.expires_in <= 0 ||
            (data.expires_at !== undefined && (!Number.isSafeInteger(data.expires_at) || data.expires_at <= 0)) ||
            (bound.session && !matchesRaceSession(bound.session, data))) return unavailable();
      }
      return await bound.current() && !signal.aborted ? new Response(bytes, response) : unavailable();
    }, 8000, parent).catch(unavailable);
  };
}

// getUser() keeps the SDK lock while it reads the response body. Its
// explicit-token variant skips that lock but can still remove the stored
// session on session_not_found, even after another login has replaced it.
function readIdentity(request: typeof fetch, input: RequestInfo | URL, init: RequestInit | undefined,
  read?: ReadSession): Promise<Response> {
  const original = input instanceof Request ? input : undefined;
  const parent = init?.signal ?? original?.signal;
  const unavailable = () => new Response(null, { status: 503 });
  const sent = new Headers(init?.headers ?? original?.headers).get('authorization');
  return withRequestDeadline(async signal => {
    const response = await request(input, { ...init, signal, redirect: 'error', cache: 'no-store' });
    if (signal.aborted || response.redirected) return unavailable();
    if (!response.body || response.status === 204 || response.status === 205) return response;
    const bytes = await response.arrayBuffer();
    if (signal.aborted) return unavailable();
    if (!response.ok && read) {
      const error = JSON.parse(new TextDecoder().decode(bytes));
      if (error?.code === 'session_not_found' || error?.error_code === 'session_not_found') {
        // Never call Auth recursively under its own lock. Check the same
        // storage adapter it uses, after the last byte of the rejection.
        const saved = await read();
        const token = saved && JSON.parse(saved)?.access_token;
        if (typeof token !== 'string' || !token || sent !== 'Bearer ' + token) return unavailable();
      }
    }
    return signal.aborted ? unavailable() : new Response(bytes, response);
  }, 10_000, parent).catch(unavailable);
}

// The pinned PostgREST SDK turns an array-shaped 404 into a successful
// empty list and a blank 404 into a successful write. Keep structured
// server rejections (including missing RPCs) but surface unconfirmed replies
// as transport failures. Never replay a request here.
async function checkRestResponse(response: Response) {
  if (response.status !== 404) return response;
  const bytes = await response.arrayBuffer();
  let rejection;
  try { rejection = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { /* A gateway may send an empty body or an HTML error page. */ }
  // maybeSingle also turns details containing "0 rows" into a 200,
  // even on a failed request. A 404 is never evidence of zero matches.
  if (typeof rejection?.code !== 'string' || !rejection.code.trim() ||
      typeof rejection.message !== 'string' || !rejection.message.trim() ||
      (typeof rejection.details === 'string' && rejection.details.includes('0 rows'))) {
    throw new TypeError('Unconfirmed database response');
  }
  return new Response(bytes, response);
}

// Auth selects its bearer under a separate lock after the identity read.
// Check the actual SDK request synchronously, without retaining its payload.
export function createAccountAuthTransport(request: typeof fetch = fetch, baseUrl?: string,
  readBrowserSession?: () => string | null | undefined, readStoredSession: ReadSession | undefined = readBrowserSession) {
  const endpoint = baseUrl && new URL('auth/v1/user', baseUrl.endsWith('/') ? baseUrl : baseUrl + '/');
  const rest = endpoint && new URL('../../rest/v1/', endpoint);
  const logout = endpoint && new URL('logout', endpoint);
  const refresh = endpoint && new URL('token?grant_type=refresh_token', endpoint);
  const refreshSession = createSessionRefresh(request, readStoredSession);
  let active: Permit | undefined;

  // A local conflict avoids treating a refused dispatch as a retryable
  // network failure. No user or session data is included in the error.
  const refused = () => new Response('{"message":"Account update unavailable"}', { status: 409 });
  const current = (permit: Permit) => {
    if (permit.session.aborted || permit !== active) return false;
    try {
      permit.assertCurrent();
      // Storage changes can precede the SDK's cross-tab notification. Never
      // await getSession here: the calling SDK may already own the auth lock.
      const raw = readBrowserSession?.();
      if (raw == null) return !permit.observedStorage; // SDK memory fallback
      permit.observedStorage = true;
      return matchesRaceSession(permit.session, JSON.parse(raw));
    } catch { return false; }
  };
  const guardedFetch: typeof fetch = (input, init) => {
    const original = input instanceof Request ? input : undefined;
    const method = (init?.method ?? original?.method)?.toUpperCase();
    const url = new URL(original?.url ?? String(input), endpoint || 'https://local.invalid');
    if (rest && url.origin === rest.origin && url.pathname.startsWith(rest.pathname)) {
      return request(input, init).then(checkRestResponse);
    }
    if ((method ?? 'GET') === 'GET' && endpoint && url.href === endpoint.href)
      return readIdentity(request, input, init, readStoredSession);
    if (method !== 'PUT' && method !== 'POST') return request(input, init);
    let action: Permit['action'] = 'update';
    if (method === 'POST') {
      if (refresh && url.href === refresh.href) return refreshSession(input, init);
      if (url.pathname !== (logout ? logout.pathname : '/auth/v1/logout')) return request(input, init);
      // Only the offline iOS rehearsal explicitly requests local sign-out.
      // Auth treats 401, 403 and 404 as successful logout and drops storage.
      if (url.search === '?scope=local') action = 'logout-local';
      else if (url.search === '?scope=global') action = 'logout';
      else return Promise.resolve(refused());
    } else if (url.pathname !== (endpoint ? endpoint.pathname : '/auth/v1/user')) return request(input, init);

    const permit = active;
    if (!permit || permit.action !== action || permit.used || (endpoint && endpoint.origin !== url.origin)) return Promise.resolve(refused());
    permit.used = true;
    const auth = new Headers(init?.headers ?? original?.headers).get('authorization');
    const token = auth?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
    if (!token || !matchesRaceSession(permit.session, {access_token: token, user: {id: permit.id}}) || !current(permit)) {
      return Promise.resolve(refused());
    }
    return request(input, { ...init, redirect: 'error' }).then(async response => {
      if (!current(permit)) return refused();
      // Chrome may expose a stream even for No Content. Constructing a
      // replacement Response with an empty buffer and status 204/205 throws.
      if (response.status === 204 || response.status === 205) return response;
      const mayClear = action !== 'update' && [401, 403, 404].includes(response.status);
      if ((!response.ok && !mayClear) || !response.body) return response;
      // Fetch resolves at the headers. A new login can arrive while the
      // body streams, before Auth saves or clears the session.
      const body = await response.arrayBuffer();
      return current(permit) ? new Response(body, response) : refused();
    });
  };

  async function run<T>(
    id: string | null | undefined, session: AbortSignal | undefined,
    assertCurrent: () => void, dispatch: () => Promise<T>, action: Permit['action'] = 'update',
  ): Promise<T> {
    if (!id || !session || session.aborted || active) throw new Error('Account update unavailable');
    assertCurrent();
    active = { id, session, assertCurrent, action, used: false };
    try {
      const result = await dispatch();
      // Successful logout has already retired this signal via SIGNED_OUT.
      if (action !== 'update') return result;
      assertCurrent();
      if (session.aborted) throw new Error('Account session changed');
      return result;
    } finally {
      // Keep ownership through SDK settlement, including after retirement.
      active = undefined;
    }
  }
  return { fetch: guardedFetch, run };
}
