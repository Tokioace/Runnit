import type { SupabaseClient } from '@supabase/supabase-js';
import { hasUniqueOwnedHistoryRows } from '../lib/runnerHistory.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

const sources = {
  duels: { table: 'duel_results', id: 'duel_id', stamp: 'created_at' },
  ghosts: { table: 'ghost_run_sessions', id: 'id', stamp: 'created_at' },
  finishedGhosts: { table: 'ghost_run_sessions', id: 'id', stamp: 'created_at' },
  archive: { table: 'archived_personal_duel_times', id: 'id', stamp: 'occurred_at' },
} as const;
type Source = keyof typeof sources;
type Cursor = { stamp: string; id: string; secondMs: number; micros: number };
type Options = {
  pageSize: number;
  maxRequests: number;
  signal: AbortSignal;
  timeoutMs?: number;
  beforeRequest?: () => void;
};

/** Retain the HTTP status for the existing optional-column fallback. */
export class OwnedHistoryResponseError extends Error {
  readonly status: number;
  readonly responseError: unknown;
  constructor(status: number, responseError: unknown) {
    super(responseError && typeof responseError === 'object' && 'message' in responseError &&
      typeof responseError.message === 'string' ? responseError.message : 'Owned history read failed');
    this.status = status;
    this.responseError = responseError;
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// PostgREST timestamptz, including the original six-digit fractional part.
function cursorOf(row: Record<string, unknown>, source: typeof sources[Source]): Cursor {
  const stamp = row[source.stamp], id = row[source.id];
  if (typeof stamp !== 'string' || typeof id !== 'string' || !uuid.test(id))
    throw new Error('Invalid history cursor');
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(stamp);
  if (!match) throw new Error('Invalid history timestamp');
  const local = Date.parse(match[1] + 'Z');
  const secondMs = Date.parse(match[1] + match[3]);
  if (!Number.isFinite(local) || !Number.isFinite(secondMs) ||
      new Date(local).toISOString().slice(0, 19) !== match[1])
    throw new Error('Invalid history timestamp');
  return { stamp, id, secondMs, micros: Number((match[2] ?? '').padEnd(6, '0')) };
}

function precedes(next: Cursor, previous: Cursor): boolean {
  if (next.secondMs !== previous.secondMs) return next.secondMs < previous.secondMs;
  if (next.micros !== previous.micros) return next.micros < previous.micros;
  return next.id < previous.id;
}

/** Shared validation for a keyset page or a full ordered SQL snapshot.
 * Preserve the original microsecond cursor and owner/identity checks.
 * The caller may carry seen IDs and the last cursor between pages.
 */
export function validateCompleteOwnedRows(
  data: unknown, source: Source, owner: string, maxRows: number,
  seen = new Set<string>(), cursor?: Cursor,
): { rows: Record<string, unknown>[]; cursor: Cursor | undefined } {
  const spec = sources[source];
  if (!spec || !uuid.test(owner) || !Array.isArray(data) || data.length > maxRows ||
      !hasUniqueOwnedHistoryRows(data, spec.id, owner))
    throw new Error('Invalid owned history page');
  const rows = data as Record<string, unknown>[];
  for (const row of rows) {
    if (source === 'finishedGhosts' && row.run_state !== 'finished')
      throw new Error('Invalid finished Ghost page');
    const next = cursorOf(row, spec);
    if (seen.has(next.id) || (cursor && !precedes(next, cursor)))
      throw new Error('Non-progressing history cursor');
    seen.add(next.id);
    cursor = next;
  }
  return { rows, cursor };
}

/**
 * Staged complete-statistics reader, not yet wired to UI.
 * Return rows only after a confirmed empty terminal page. A short page
 * alone is not proof of completion (REST max_rows may be lower than requested).
 * The request and total-time budgets fail closed, never publish partial totals.
 * Keyset order is stable, but separate HTTP reads are not a transactional snapshot.
 * Caller must retire the parent signal on account change.
 */
export async function readCompleteOwnedRows(
  client: SupabaseClient, source: Source, owner: string, columns: string, options: Options,
): Promise<Record<string, unknown>[]> {
  const spec = sources[source];
  const { pageSize, maxRequests, signal } = options;
  if (!spec || !uuid.test(owner) || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 150 ||
      !Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > 100)
    throw new Error('Invalid complete history read budget');
  return withRequestDeadline(async totalSignal => {
    const rows: Record<string, unknown>[] = [];
    const seen = new Set<string>();
    let cursor: Cursor | undefined;
    for (let request = 0; request < maxRequests; request++) {
      if (totalSignal.aborted) throw new Error('Retired history request');
      const current = cursor;
      options.beforeRequest?.();
      const response = await withRequestDeadline(child => {
        let query = client.from(spec.table).select(columns).eq('user_id', owner);
        if (source === 'finishedGhosts') query = query.eq('run_state', 'finished');
        if (current) query = query.or(
          spec.stamp + '.lt.' + current.stamp + ',and(' + spec.stamp + '.eq.' + current.stamp +
          ',' + spec.id + '.lt.' + current.id + ')',
        );
        return query.order(spec.stamp, { ascending: false }).order(spec.id, { ascending: false })
          .limit(pageSize).abortSignal(child);
      }, 15000, totalSignal);
      if (totalSignal.aborted) throw new Error('Retired history request');
      if (response.error) throw new OwnedHistoryResponseError(response.status, response.error);
      const page = validateCompleteOwnedRows(response.data, source, owner, pageSize, seen, cursor);
      if (page.rows.length === 0) return rows;
      for (const row of page.rows) rows.push(row);
      cursor = page.cursor;
    }
    throw new Error('Complete history request budget exhausted');
  }, options.timeoutMs ?? 60000, signal);
}
