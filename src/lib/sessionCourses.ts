import { lengthOf, type Point } from '../street/geometry.ts';
import { routeIssue } from '../street/footRoute.ts';

export type DraftCourse = {
  id: string;
  name: string;
  points: Point[];
  meters: number;
  parent?: string;
};

// The existing Auth lifetime survives a token refresh, but never a session
// replacement, even for the same account. Do not retain a user ID, token or
// itinerary in Web Storage. Private server copies are a separate opt-in.
const drafts = new WeakMap<AbortSignal, DraftCourse[]>();

export function sessionCourses(session: AbortSignal): DraftCourse[] {
  return session.aborted ? [] : structuredClone(drafts.get(session) ?? []);
}

export function saveDraft(session: AbortSignal, name: string, points: Point[], parent?: string) {
  if (session.aborted) throw Error('Sitzung beendet.');
  const issue = routeIssue(points);
  if (issue || !name.trim() || name.length > 64) throw Error(issue || 'Streckenname prüfen.');
  let entries = drafts.get(session);
  if (!entries) {
    entries = [];
    drafts.set(session, entries);
    session.addEventListener('abort', () => drafts.delete(session), {once:true});
  }
  const id = 'local-' + crypto.randomUUID();
  entries.unshift({id, name:name.trim(), points:structuredClone(points), meters:lengthOf(points), parent});
  return {id};
}

export function deleteDraft(session: AbortSignal, id: string) {
  const entries = drafts.get(session);
  if (!session.aborted && entries) drafts.set(session, entries.filter(c => c.id !== id));
}
