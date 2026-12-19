import type { SupabaseClient } from '@supabase/supabase-js';
import { matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

const failed = () => new Error('Streckenanfrage nicht bestätigt.');

// A screen request can retire independently of the login that opened it.
// Use one deadline for verification, dispatch and checking the reply.
export async function withCourseSession<T>(
  client: SupabaseClient, userId: string, sessionSignal: AbortSignal, signal: AbortSignal,
  send: (bearer: string, inner: AbortSignal) => PromiseLike<T>,
): Promise<T> {
  if (!sessionSignal || sessionSignal.aborted || !signal || signal.aborted) throw failed();
  const operation = new AbortController();
  const cancel = () => operation.abort();
  sessionSignal.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  try {
    const response = await withRequestDeadline(async inner => {
      async function bearer() {
        const {data,error} = await client.auth.getSession();
        const session = data.session;
        if (inner.aborted || error || session?.user?.id !== userId || !matchesRaceSession(sessionSignal, session) ||
            typeof session.expires_at !== 'number' || !Number.isFinite(session.expires_at) ||
            session.expires_at*1000 <= Date.now()) throw failed();
        return session.access_token;
      }
      const token = await bearer();
      if (inner.aborted) throw failed();
      const verified = await client.auth.getUser(token);
      if (inner.aborted || verified.error || verified.data.user?.id !== userId ||
          token !== await bearer() || inner.aborted) throw failed();
      // The SDK may re-read Auth while preparing its request. Pin the verified bearer.
      const result = await send('Bearer '+token, inner);
      if (inner.aborted || token !== await bearer()) throw failed();
      return result;
    }, undefined, operation.signal);
    if (operation.signal.aborted) throw failed();
    return response;
  } catch {
    // Transport errors can include route or account data.
    throw failed();
  } finally {
    sessionSignal.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}
