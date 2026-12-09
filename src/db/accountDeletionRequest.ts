import { supabase } from '../lib/supabaseClient';
import { isDeletionConfirmation, parseDeletionRequest } from '../lib/accountDeletionRequest';
import { withRequestDeadline } from '../lib/requestDeadline';

async function requireAccount(userId: string, signal?: AbortSignal) {
  const { data, error } = await withRequestDeadline(() => supabase.auth.getUser(), 15000, signal);
  if (error || data.user?.id !== userId) throw new Error('Account mismatch');
}
export async function readAccountDeletionRequest(userId: string, signal?: AbortSignal) {
  await requireAccount(userId, signal);
  const { data, error } = await withRequestDeadline(requestSignal => supabase.from('account_deletion_requests')
    .select('requested_at').eq('user_id', userId).abortSignal(requestSignal).maybeSingle(), 15000, signal);
  if (error) throw error;
  if (data === null) return null;
  const request = parseDeletionRequest(data);
  if (!request) throw new Error('Invalid request response');
  return request;
}
export async function requestAccountDeletion(userId: string, confirmation: string, signal?: AbortSignal) {
  if (!isDeletionConfirmation(confirmation)) throw new Error('Confirmation required');
  await requireAccount(userId, signal);
  const { error } = await withRequestDeadline(requestSignal => supabase.from('account_deletion_requests')
    .insert({ user_id: userId }).abortSignal(requestSignal), 15000, signal);
  if (error && error.code !== '23505') throw error;
  // A timed-out mutation may have committed; a later retry is confirmed
  // only by reading the same account's server row, never by assuming rollback.
  const request = await readAccountDeletionRequest(userId, signal);
  if (!request) throw new Error('Request not confirmed');
  return request;
}
