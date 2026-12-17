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
