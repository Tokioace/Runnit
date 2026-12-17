import { supabase } from '../lib/supabaseClient';
import { isDeletionConfirmation, parseDeletionRequest } from '../lib/accountDeletionRequest';
import { withRequestDeadline } from '../lib/requestDeadline';

async function requireAccount(userId: string, signal?: AbortSignal) {
  const { data, error } = await withRequestDeadline(() => supabase.auth.getUser(), 15000, signal);
  if (error || data.user?.id !== userId) throw new Error('Account mismatch');
}
export async function readAccountDeletionRequest(userId: string, signal?: AbortSignal) {
  await requireAccount(userId, signal);
  const { data, error, status } = await withRequestDeadline(requestSignal => supabase.from('account_deletion_requests')
    .select('user_id,requested_at').eq('user_id', userId).abortSignal(requestSignal), 15000, signal);
  // Only an explicit empty list authorizes offering a new request.
  if (error || status !== 200 || !Array.isArray(data) || data.length > 1) throw new Error('Invalid request response');
  if (!data.length) return null;
  const request = parseDeletionRequest(data[0]);
  if (!request || data[0].user_id !== userId) throw new Error('Invalid request response');
  return request;
}
export async function requestAccountDeletion(userId: string, confirmation: string, signal?: AbortSignal) {
  if (!isDeletionConfirmation(confirmation)) throw new Error('Confirmation required');
  await requireAccount(userId, signal);
  // Neither the insert response (including a duplicate or gateway error)
  // nor a timeout establishes the current status. Never replay the insert.
  try {
    await withRequestDeadline(requestSignal => supabase.from('account_deletion_requests')
      .insert({ user_id: userId }).abortSignal(requestSignal), 15000, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  // Use a fresh deadline and verify the signed-in owner again.
  const request = await readAccountDeletionRequest(userId, signal);
  if (!request) throw new Error('Request not confirmed');
  return request;
}
