import type { SupabaseClient } from '@supabase/supabase-js';
import { withCourseSession } from './courseSession.ts';
import type { DraftCourse } from '../lib/sessionCourses.ts';
import { routeIssue } from '../street/footRoute.ts';
import { lengthOf } from '../street/geometry.ts';

const fields = 'id,user_id,name,points,meters,parent_id,created_at';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const courseId = (id: unknown): id is string =>
  typeof id === 'string' && uuid.test(id) && id[14] === '4' && '89ab'.includes(id[19]);
type Draft = Omit<DraftCourse, 'meters'>;

export class PrivateCoursesUnavailable extends Error {
  constructor() {
    super('Private Strecken sind für dieses Konto noch nicht verfügbar.');
    this.name = 'PrivateCoursesUnavailable';
  }
}

function requireSession(userId: string, session: AbortSignal, signal: AbortSignal) {
  if (!session || session.aborted || !signal || signal.aborted || typeof userId !== 'string' || !uuid.test(userId))
    throw new Error('Sitzung nicht verfügbar.');
}

function validate({id, name, points, parent}: Draft) {
  if (!courseId(id) || (parent !== undefined && (!courseId(parent) || parent === id)) ||
      typeof name !== 'string' || !name || name.startsWith(' ') || name.endsWith(' ') || [...name].length > 64 ||
      /[\u0000-\u001f\u007f]/.test(name) || !Array.isArray(points) || routeIssue(points))
    throw new Error('Ungültiger Streckenentwurf.');
}

function decode(row: unknown, userId: string): DraftCourse {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Strecke fehlt.');
  const r = row as Record<string, unknown>;
  const parent = r.parent_id === null ? undefined : r.parent_id;
  if (r.user_id !== userId || typeof r.created_at !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T/.test(r.created_at) || !Number.isFinite(Date.parse(r.created_at)) ||
      typeof r.name !== 'string' || !Array.isArray(r.points) || !courseId(r.id) ||
      (r.parent_id !== null && !courseId(parent)) || typeof r.meters !== 'number' || !Number.isFinite(r.meters))
    throw new Error('Strecke nicht bestätigt.');
  const draft: Draft = {id:r.id, name:r.name, points:r.points, parent:typeof parent === 'string' ? parent : undefined};
  validate(draft);
  // PostgreSQL and JavaScript compute the same spherical length independently.
  const meters = lengthOf(draft.points);
  if (Math.abs(meters - r.meters) > 0.00001) throw new Error('Streckenlänge weicht ab.');
  return {...draft, points:structuredClone(draft.points), meters};
}

function checkAvailability({status, data, error}: {
  status:number; data:unknown; error:{code:string;message:string} | null;
}) {
  if (status === 404 && data === null && (
    (error?.code === 'PGRST205' && error.message === "Could not find the table 'public.private_courses' in the schema cache") ||
    (error?.code === '42P01' && error.message === 'relation "public.private_courses" does not exist')
  )) throw new PrivateCoursesUnavailable();
}

// Creating a course should not download every stored path. Probe only
// owner-scoped metadata before offering an explicit private upload.
export async function checkPrivateCourses(
  supabase: SupabaseClient, userId: string, session: AbortSignal, signal: AbortSignal,
): Promise<void> {
  requireSession(userId, session, signal);
  const response = await withCourseSession(supabase, userId, session, signal, (bearer, s) => supabase.from('private_courses')
    .select('id,user_id').eq('user_id', userId).limit(1).setHeader('Authorization', bearer).abortSignal(s));
  requireSession(userId, session, signal);
  checkAvailability(response);
  const {status, data, error} = response;
  if (error || status !== 200 || !Array.isArray(data) || data.length > 1 ||
      data.some(row => row?.user_id !== userId || !courseId(row?.id)))
    throw new Error('Privater Speicher konnte nicht geprüft werden.');
}

// Older versions may be outside the most recent 100 directory entries.
export async function getPrivateCourse(
  supabase: SupabaseClient, userId: string, session: AbortSignal, id: string, signal: AbortSignal,
): Promise<DraftCourse | null> {
  requireSession(userId, session, signal);
  if (!courseId(id)) throw new Error('Ungültige Streckenkennung.');
  const response = await withCourseSession(supabase, userId, session, signal, (bearer, s) => supabase.from('private_courses')
    .select(fields).eq('user_id', userId).eq('id', id).setHeader('Authorization', bearer).abortSignal(s).maybeSingle());
  requireSession(userId, session, signal);
  checkAvailability(response);
  const {status, data, error} = response;
  if (error || status !== 200) throw new Error('Strecke konnte nicht geladen werden.');
  if (data === null) return null;
  const saved = decode(data, userId);
  if (saved.id !== id) throw new Error('Strecke nicht bestätigt.');
  return saved;
}

// Confirm the exact version that the runner inspected. A matching length
// alone cannot establish the direction of travel.
export async function confirmPrivateCourse(
  supabase: SupabaseClient, userId: string, session: AbortSignal, draft: Draft, signal: AbortSignal,
): Promise<boolean> {
  const saved = await getPrivateCourse(supabase, userId, session, draft.id, signal);
  requireSession(userId, session, signal);
  return !!saved && saved.name === draft.name && saved.parent === draft.parent &&
    saved.points.length === draft.points.length &&
    saved.points.every(([x,y], i) => x === draft.points[i][0] && y === draft.points[i][1]);
}

export async function listPrivateCourses(
  supabase: SupabaseClient, userId: string, session: AbortSignal, signal: AbortSignal,
): Promise<DraftCourse[]> {
  requireSession(userId, session, signal);
  const {data, error, status} = await withCourseSession(supabase, userId, session, signal, (bearer, s) => supabase.from('private_courses')
    .select(fields).eq('user_id', userId).order('created_at', {ascending:false})
    .order('id', {ascending:true}).limit(100).setHeader('Authorization', bearer).abortSignal(s));
  requireSession(userId, session, signal);
  checkAvailability({status, data, error});
  if (error || status !== 200 || !Array.isArray(data) || data.length > 100)
    throw new Error('Private Strecken konnten nicht geladen werden.');
  const courses = data.map(row => decode(row, userId));
  if (new Set(courses.map(c => c.id)).size !== courses.length) throw new Error('Doppelte Streckenkennung.');
  return courses;
}

export async function savePrivateCourse(
  supabase: SupabaseClient, userId: string, session: AbortSignal, draft: Draft, signal: AbortSignal,
): Promise<{id:string}> {
  requireSession(userId, session, signal);
  const {id, name, parent, points} = structuredClone(draft);
  validate({id, name, parent, points});
  if (name !== name.trim()) throw new Error('Ungültiger Streckenname.');
  const message = 'Speicherung nicht bestätigt. Bitte prüfe deine privaten Strecken.';
  // Never resend an ambiguous mutation. An explicit retry reuses this UUID.
  let dispatched = false;
  const written = await withCourseSession(supabase, userId, session, signal, (bearer, s) => {
    dispatched = true;
    return supabase.rpc('save_private_course', {
      p_user_id:userId, p_id:id, p_name:name, p_points:points, p_parent_id:parent ?? null,
    }).setHeader('Authorization', bearer).abortSignal(s);
  }).catch(() => {
    if (!dispatched) throw new Error(message);
    return null;
  });
  requireSession(userId, session, signal);
  if (written && ((written.status >= 400 && written.status < 500 && ![408,499].includes(written.status)) ||
      (written.data != null && written.data !== id))) throw new Error(message);

  // Even a positive acknowledgement requires an exact owner-scoped readback.
  const confirmed = await confirmPrivateCourse(supabase, userId, session, {id,name,parent,points}, signal);
  requireSession(userId, session, signal);
  if (!confirmed) throw new Error(message);
  return {id};
}

export async function deletePrivateCourse(
  supabase: SupabaseClient, userId: string, session: AbortSignal, id: string, signal: AbortSignal,
): Promise<void> {
  requireSession(userId, session, signal);
  if (!courseId(id)) throw new Error('Ungültige Streckenkennung.');
  const {data, error, status} = await withCourseSession(supabase, userId, session, signal, (bearer, s) => supabase.rpc('delete_private_course', {
    p_user_id:userId, p_id:id,
  }).setHeader('Authorization', bearer).abortSignal(s));
  requireSession(userId, session, signal);
  // An empty SELECT could also be caused by denied access or session expiry.
  if (error || status !== 200 || data !== true) throw new Error('Löschung nicht bestätigt.');
}

// One writer per mounted editor. Keep the retry ID only in memory and bind
// it to the exact edit. A manual retry cannot create a duplicate version.
export function privateCourseWriter(supabase: SupabaseClient, userId:string, session:AbortSignal) {
  let intent: {key:string;id:string} | undefined;
  return async (draft: Omit<Draft,'id'> & {public:boolean}, signal:AbortSignal) => {
    requireSession(userId, session, signal);
    if (draft.public !== false) throw new Error('Speicherort nicht verfügbar.');
    const {name, points, parent} = draft;
    const key = JSON.stringify([name, points, parent]);
    if (intent?.key !== key) intent = {key, id:crypto.randomUUID()};
    try {
      return await savePrivateCourse(supabase, userId, session, {id:intent.id, name, points, parent}, signal);
    } catch {
      // Do not surface transport messages that may contain route data.
      throw new Error('Speicherung nicht bestätigt. Prüfe deine privaten Strecken oder versuche es erneut.');
    }
  };
}
