import type { Session } from '@supabase/supabase-js';
import { matchesRaceSession } from './authSessionLifetime.ts';

export type DuelWriteAccess =
  | { signal: AbortSignal; token: string }
  | { signal: AbortSignal; preview: true };

// Use the login that owns the mounted race. A refresh can rotate its bearer,
// but a new login for the same user must not inherit a pending request.
// The isolated Street build uses its own cookie transport and never calls
// this function with a synthetic account in place of a Supabase session.
export function duelWriteAccess(
  signal: AbortSignal | undefined,
  userId: string,
  session: Session | null,
): DuelWriteAccess | undefined {
  if (!signal || !userId || session?.user?.id !== userId ||
      !Number.isSafeInteger(session.expires_at) || !session.expires_at ||
      session.expires_at * 1000 <= Date.now() || !matchesRaceSession(signal, session)) return;
  return { signal, token: session.access_token };
}

// The SDK resolves getSession again during dispatch. Only pin the builder
// for this request. Never persist a bearer or modify shared client headers.
export function bindDuelAccess<T extends { setHeader(name: string, value: string): unknown }>(
  query: T, access: DuelWriteAccess,
): T {
  if (!access?.signal || access.signal.aborted ||
      ('token' in access ? !access.token : access.preview !== true)) {
    throw new Error('Missing duel session');
  }
  if ('token' in access) query.setHeader('Authorization', 'Bearer ' + access.token);
  return query;
}
