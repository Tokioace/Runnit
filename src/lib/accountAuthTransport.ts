import { matchesRaceSession } from './authSessionLifetime.ts';

type Update = {
  id: string;
  session: AbortSignal;
  assertCurrent: () => void;
  used: boolean;
};

// Auth selects its bearer under a separate lock after the identity read.
// Check the actual SDK request synchronously, without retaining its payload.
export function createAccountAuthTransport(request: typeof fetch = fetch, baseUrl?: string) {
  const endpoint = baseUrl && new URL('auth/v1/user', baseUrl.endsWith('/') ? baseUrl : baseUrl + '/');
  let active: Update | undefined;

  // A local conflict avoids treating a refused dispatch as a retryable
  // network failure. No user or session data is included in the error.
  const refused = () => new Response('{"message":"Account update unavailable"}', { status: 409 });
  const guardedFetch: typeof fetch = (input, init) => {
    const original = input instanceof Request ? input : undefined;
    if ((init?.method ?? original?.method)?.toUpperCase() !== 'PUT') return request(input, init);
    const url = new URL(original?.url ?? String(input), endpoint || 'https://local.invalid');
    if (url.pathname !== (endpoint ? endpoint.pathname : '/auth/v1/user')) return request(input, init);

    const update = active;
    if (!update || update.used || (endpoint && endpoint.origin !== url.origin)) return Promise.resolve(refused());
    update.used = true;
    const auth = new Headers(init?.headers ?? original?.headers).get('authorization');
    const token = auth?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
    if (!token || !matchesRaceSession(update.session, {access_token: token, user: {id: update.id}})) {
      return Promise.resolve(refused());
    }
    try { update.assertCurrent(); } catch { return Promise.resolve(refused()); }
    return request(input, { ...init, redirect: 'error' }).then(async response => {
      if (update.session.aborted) return refused();
      if (!response.ok || !response.body) return response;
      // Fetch resolves at the headers. A new login can arrive while the
      // body streams, before Auth parses it and saves the previous session.
      const body = await response.arrayBuffer();
      return update.session.aborted ? refused() : new Response(body, response);
    });
  };

  async function run<T>(
    id: string | null | undefined, session: AbortSignal | undefined,
    assertCurrent: () => void, updateUser: () => Promise<T>,
  ): Promise<T> {
    if (!id || !session || session.aborted || active) throw new Error('Account update unavailable');
    assertCurrent();
    active = { id, session, assertCurrent, used: false };
    try {
      const result = await updateUser();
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
