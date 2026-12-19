import { matchesRaceSession } from './authSessionLifetime.ts';

type Permit = {
  action: 'update' | 'logout' | 'logout-local';
  id: string;
  session: AbortSignal;
  assertCurrent: () => void;
  used: boolean;
  observedStorage?: boolean;
};

// Auth selects its bearer under a separate lock after the identity read.
// Check the actual SDK request synchronously, without retaining its payload.
export function createAccountAuthTransport(request: typeof fetch = fetch, baseUrl?: string,
  readBrowserSession?: () => string | null | undefined) {
  const endpoint = baseUrl && new URL('auth/v1/user', baseUrl.endsWith('/') ? baseUrl : baseUrl + '/');
  const logout = endpoint && new URL('logout', endpoint);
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
    if (method !== 'PUT' && method !== 'POST') return request(input, init);
    const url = new URL(original?.url ?? String(input), endpoint || 'https://local.invalid');
    let action: Permit['action'] = 'update';
    if (method === 'POST') {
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
