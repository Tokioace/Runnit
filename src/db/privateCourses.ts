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

// The account can still read its existing courses when only the writer
// is missing. Never turn a lost acknowledgement into a local fallback.
export class PrivateCourseWriteUnavailable extends Error {
  constructor() {
    super('Privates Speichern ist hier noch nicht verfügbar.');
    this.name = 'PrivateCourseWriteUnavailable';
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
  verifyAbsence = false,
): Promise<DraftCourse | null> {
  requireSession(userId, session, signal);
  if (!courseId(id)) throw new Error('Ungültige Streckenkennung.');
  const response = await withCourseSession(supabase, userId, session, signal, (bearer, s) => supabase.from('private_courses')
    .select(fields, verifyAbsence ? {count:'exact'} : {}).eq('user_id', userId).eq('id', id).setHeader('Authorization', bearer).abortSignal(s));
  requireSession(userId, session, signal);
  checkAvailability(response);
  const {status, data, error} = response;
  // Only an explicit [] may admit another attempt. maybeSingle also returns
  // null for a missing response body, which leaves the previous write unknown.
  if (error || status !== 200 || !Array.isArray(data) || data.length > 1)
    throw new Error('Strecke konnte nicht geladen werden.');
  if (data.length === 0) {
    // postgrest-js maps HTTP 404 with an array body to 200/[] without
    // Content-Range. Require the database count before retrying a write.
    if (verifyAbsence && response.count !== 0) throw new Error('Fehlende Streckenbestätigung.');
    return null;
  }
  const saved = decode(data[0], userId);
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
  return !!saved && sameCourse(saved, draft);
}

function sameCourse(saved: DraftCourse, draft: Draft) {
  return saved.id === draft.id && saved.name === draft.name && saved.parent === draft.parent &&
    saved.points.length === draft.points.length &&
    saved.points.every(([x,y], i) => x === draft.points[i][0] && y === draft.points[i][1]);
}

export type CourseCursor = {id:string; createdAt:string};

// Keep PostgreSQL's microseconds. Date alone would skip versions saved
// within the same millisecond. Only validated server values enter .or().
function position({id,createdAt}:CourseCursor) {
  const timestamp = typeof createdAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/.exec(createdAt);
  if (!courseId(id) || !timestamp || !Number.isFinite(Date.parse(createdAt)))
    throw new Error('Ungültige Streckenposition.');
  const micros = (timestamp[1] ?? '').padEnd(6,'0').slice(3);
  return {id, time:BigInt(Date.parse(createdAt)) * BigInt(1000) + BigInt(micros)};
}

export async function listPrivateCourses(
  supabase: SupabaseClient, userId: string, session: AbortSignal, signal: AbortSignal,
  after?: CourseCursor,
): Promise<{courses:DraftCourse[]; next?:CourseCursor; remaining?:number}> {
  requireSession(userId, session, signal);
  const cursor = after && {...after};
  let previous = cursor && position(cursor);
  const {data, error, status, count} = await withCourseSession(supabase, userId, session, signal, (bearer, s) => {
    const query = supabase.from('private_courses').select(fields,{count:'exact'}).eq('user_id', userId);
    if (cursor) query.or(`created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.gt.${cursor.id})`);
    return query.order('created_at', {ascending:false}).order('id', {ascending:true})
      .limit(100).setHeader('Authorization', bearer).abortSignal(s);
  });
  requireSession(userId, session, signal);
  checkAvailability({status, data, error});
  if (error || ![200,206].includes(status) || !Array.isArray(data) || data.length > 100 ||
      (count != null && (!Number.isSafeInteger(count) || count < data.length || (!data.length && count))) ||
      (status === 206 && !data.length) || (cursor && !data.length && count !== 0))
    throw new Error('Private Strecken konnten nicht geladen werden.');
  let last:CourseCursor | undefined;
  const courses = data.map(row => {
    const course = decode(row, userId);
    last = {id:course.id, createdAt:row.created_at};
    const current = position(last);
    if (previous && (current.time > previous.time || (current.time === previous.time && current.id <= previous.id)))
      throw new Error('Reihenfolge der Strecken nicht bestätigt.');
    previous = current;
    return course;
  });
  if (new Set(courses.map(c => c.id)).size !== courses.length) throw new Error('Doppelte Streckenkennung.');
  const more = count == null ? status === 206 || data.length === 100 : count > data.length;
  return {courses,next:more ? last : undefined,remaining:count == null ? undefined : count - courses.length};
}

// A return from detail needs at most one extra version, even if the runner
// reached it through many pages. Recheck access instead of caching paths.
export async function openPrivateDirectory(
  supabase: SupabaseClient, userId:string, session:AbortSignal, signal:AbortSignal, selectedId?:string,
) {
  const page = await listPrivateCourses(supabase, userId, session, signal);
  const outside = selectedId && page.next && !page.courses.some(course => course.id === selectedId);
  const selected = outside ? await getPrivateCourse(supabase, userId, session, selectedId, signal) : null;
  requireSession(userId, session, signal);
  return {...page, next:selected && page.remaining === 1 ? undefined : page.next, selected};
}

function validateEdit(draft: Draft) {
  validate(draft);
  if (draft.name !== draft.name.trim()) throw new Error('Ungültiger Streckenname.');
}

export async function savePrivateCourse(
  supabase: SupabaseClient, userId: string, session: AbortSignal, draft: Draft, signal: AbortSignal,
): Promise<{id:string}> {
  requireSession(userId, session, signal);
  const {id, name, parent, points} = structuredClone(draft);
  validateEdit({id, name, parent, points});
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
  if (written?.status === 404 && written.data === null && written.error?.code === 'PGRST202' &&
      written.error.message === 'Could not find the function public.save_private_course(p_id, p_name, p_parent_id, p_points, p_user_id) in the schema cache') {
    throw new PrivateCourseWriteUnavailable();
  }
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

// Keep each attempted version local to this editor, including edits undone
// after a lost acknowledgement. Never persist names or coordinates for retry.
export function privateCourseWriter(supabase: SupabaseClient, userId:string, session:AbortSignal) {
  const attempts = new Map<string, string>();
  type Input = Omit<Draft,'id'> & {public:boolean};
  const keyOf = ({name,points,parent}:Omit<Draft,'id'>) => JSON.stringify([name,points,parent]);
  // Foreground recovery is deliberately separate from an explicit save.
  // Even a confirmed empty lookup here must never issue an insert.
  async function confirm(draft:Input, signal:AbortSignal):Promise<string|null> {
    requireSession(userId,session,signal);
    if (draft.public !== false) return null;
    const {name,points,parent} = structuredClone(draft);
    const id = attempts.get(keyOf({name,points,parent}));
    if (!id) return null;
    const snapshot = {id,name,points,parent};
    validateEdit(snapshot);
    const saved = await confirmPrivateCourse(supabase,userId,session,snapshot,signal);
    requireSession(userId,session,signal);
    return saved ? id : null;
  }
  async function write(draft:Input, signal:AbortSignal) {
    requireSession(userId, session, signal);
    if (draft.public !== false) throw new Error('Speicherort nicht verfügbar.');
    try {
      const {name, points, parent} = structuredClone(draft);
      const key = keyOf({name,points,parent});
      const previous = attempts.get(key);
      const id = previous ?? crypto.randomUUID();
      const snapshot = {id, name, points, parent};
      validateEdit(snapshot);
      if (previous) {
        const saved = await getPrivateCourse(supabase, userId, session, id, signal, true);
        requireSession(userId, session, signal);
        if (saved) {
          if (!sameCourse(saved, snapshot)) throw new Error('Abweichende Strecke.');
          return {id};
        }
      } else {
        attempts.set(key, id);
      }
      return await savePrivateCourse(supabase, userId, session, snapshot, signal);
    } catch (error) {
      if (error instanceof PrivateCourseWriteUnavailable) throw error;
      // Do not surface transport messages that may contain route data.
      throw new Error('Speicherung nicht bestätigt. Beim nächsten Versuch prüfen wir zuerst, ob die Strecke schon gespeichert ist.');
    }
  }
  return Object.assign(write,{confirm});
}
