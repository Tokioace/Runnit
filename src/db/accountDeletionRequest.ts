import { supabase } from '../lib/supabaseClient';
import { isDeletionConfirmation, parseDeletionRequest } from '../lib/accountDeletionRequest';
import { matchesRaceSession } from '../lib/authSessionLifetime';
import { withRequestDeadline } from '../lib/requestDeadline';

const mismatch = () => new Error('Account mismatch');

// The SDK can switch to a new login for the same owner before React is notified.
// Bind each query to the login that opened the panel and pin the verified bearer.
async function withDeletionSession<T>(
  userId: string, session: AbortSignal, signal: AbortSignal,
  send: (bearer: string, request: AbortSignal) => PromiseLike<T>,
): Promise<T> {
  if (!session || session.aborted || !signal || signal.aborted) throw mismatch();
  const operation = new AbortController();
  const cancel = () => operation.abort();
  session.addEventListener('abort', cancel);
  signal.addEventListener('abort', cancel);
  try {
    const result = await withRequestDeadline(async request => {
      async function current() {
        const { data, error } = await supabase.auth.getSession();
        const active = data.session;
        if (request.aborted || error || active?.user?.id !== userId || !matchesRaceSession(session, active) ||
            !Number.isFinite(active.expires_at) || active.expires_at * 1000 <= Date.now()) throw mismatch();
        return active.access_token;
      }
      const token = await current();
      if (request.aborted) throw mismatch();
      const { data, error } = await supabase.auth.getUser(token);
      if (request.aborted || error || data.user?.id !== userId) throw mismatch();
      if (token !== await current() || request.aborted) throw mismatch();
      const response = await send('Bearer ' + token, request);
      // A token refresh may retain the same login during the request.
      if (request.aborted) throw mismatch();
      await current();
      return response;
    }, 15000, operation.signal);
    if (operation.signal.aborted) throw mismatch();
    return result;
  } finally {
    session.removeEventListener('abort', cancel);
    signal.removeEventListener('abort', cancel);
  }
}

export async function readAccountDeletionRequest(userId: string, session: AbortSignal, signal: AbortSignal) {
  const { data, error, status } = await withDeletionSession(userId, session, signal, (bearer, requestSignal) =>
    supabase.from('account_deletion_requests').select('user_id,requested_at').eq('user_id', userId)
      .setHeader('Authorization', bearer).abortSignal(requestSignal));
  // Only an explicit empty list authorizes offering a new request.
  if (error || status !== 200 || !Array.isArray(data) || data.length > 1) throw new Error('Invalid request response');
  if (!data.length) return null;
  const request = parseDeletionRequest(data[0]);
  if (!request || data[0].user_id !== userId) throw new Error('Invalid request response');
  return request;
}

export async function requestAccountDeletion(userId: string, confirmation: string, session: AbortSignal, signal: AbortSignal) {
  if (!isDeletionConfirmation(confirmation)) throw new Error('Confirmation required');
  // Neither the insert response (including a duplicate or gateway error)
  // nor a timeout establishes the current status. Never replay the insert.
  let dispatched = false;
  try {
    await withDeletionSession(userId, session, signal, (bearer, requestSignal) => {
      dispatched = true;
      return supabase.from('account_deletion_requests').insert({ user_id: userId })
        .setHeader('Authorization', bearer).abortSignal(requestSignal);
    });
  } catch (error) {
    if (!dispatched || signal.aborted || session.aborted) throw error;
  }
  // Use a fresh deadline and verify the original login again.
  const request = await readAccountDeletionRequest(userId, session, signal);
  if (!request) throw new Error('Request not confirmed');
  return request;
}
