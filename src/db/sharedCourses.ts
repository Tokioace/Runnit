import type { SupabaseClient } from '@supabase/supabase-js';
import { matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import type { DraftCourse } from '../lib/sessionCourses.ts';
import { routeIssue } from '../street/footRoute.ts';
import { lengthOf } from '../street/geometry.ts';

export type SharedRequest =
  | {action:'publish'; id:string; course:string}
  | {action:'mine'|'list'}
  | {action:'get'|'report'|'withdraw'; id:string};

type Link = {id:string; course_id:string; name?:string};
export type SharedResponse = {links:Link[]; courses:DraftCourse[]};

export class SharedCoursesUnavailable extends Error {
  constructor() {
    super('Geteilte Strecken sind noch nicht verfügbar.');
    this.name = 'SharedCoursesUnavailable';
  }
}

const failed = () => new Error('Freigabe nicht bestätigt. Prüfe den aktuellen Stand.');
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const courseId = (value:unknown): value is string =>
  typeof value === 'string' && uuid.test(value) && value[14] === '4' && '89ab'.includes(value[19]);

function fields(value:unknown, expected:string): value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).sort().join(',') === expected;
}

// Snapshot intent before asynchronous Auth checks. Only the server reads
// the private geometry for a publish. The device never uploads it again.
function parameters(request:SharedRequest) {
  if (!request || typeof request !== 'object') throw failed();
  const {action} = request;
  if (action === 'mine' || action === 'list') {
    if (!fields(request,'action')) throw failed();
    return {p_action:action, p_id:null, p_course:null};
  }
  if (!('id' in request) || !courseId(request.id)) throw failed();
  if (action === 'publish') {
    if (!fields(request,'action,course,id') || !courseId(request.course) || request.id === request.course)
      throw failed();
    return {p_action:action, p_id:request.id, p_course:request.course};
  }
  if ((action !== 'get' && action !== 'withdraw' && action !== 'report') || !fields(request,'action,id'))
    throw failed();
  return {p_action:action, p_id:request.id, p_course:null};
}

function validName(value:unknown):value is string {
  return typeof value==='string' && !!value && !value.startsWith(' ') && !value.endsWith(' ') &&
    [...value].length<=64 && !/[\u0000-\u001f\u007f]/.test(value);
}

function link(item:unknown, mine:boolean):Link {
  if (!fields(item,mine?'course_id,id,name':'course_id,id') || !courseId(item.id) || !courseId(item.course_id) ||
      item.id === item.course_id) throw failed();
  if (mine && !validName(item.name)) throw failed();
  return {id:item.id, course_id:item.course_id, ...(mine?{name:item.name as string}:{})};
}

function course(item:unknown):DraftCourse {
  if (!fields(item,'id,meters,name,points') || !courseId(item.id) ||
      !validName(item.name) ||
      !Array.isArray(item.points) || routeIssue(item.points) ||
      typeof item.meters !== 'number' || !Number.isFinite(item.meters)) throw failed();
  const meters = lengthOf(item.points);
  if (Math.abs(meters - item.meters) > 0.00001) throw failed();
  return {id:item.id, name:item.name, points:structuredClone(item.points), meters};
}

function decode(data:unknown, {p_action,p_id,p_course}:ReturnType<typeof parameters>):SharedResponse {
  if (!fields(data,'items,ok') || data.ok !== true || !Array.isArray(data.items)) throw failed();
  const {items} = data;
  if (p_action === 'mine' || p_action === 'publish') {
    if (p_action === 'publish' && items.length !== 1) throw failed();
    const links = items.map(item=>link(item,p_action==='mine'));
    if (new Set(links.map(l=>l.id)).size !== links.length ||
        new Set(links.map(l=>l.course_id)).size !== links.length ||
        (p_action === 'publish' && (links[0].id !== p_id || links[0].course_id !== p_course)))
      throw failed();
    return {links, courses:[]};
  }
  if (p_action === 'list' || p_action === 'get') {
    if (items.length > 50 || (p_action === 'get' && items.length !== 1)) throw failed();
    const courses = items.map(course);
    if (new Set(courses.map(c=>c.id)).size !== courses.length ||
        (p_action === 'get' && courses[0].id !== p_id)) throw failed();
    return {links:[], courses};
  }
  if (items.length) throw failed();
  return {links:[], courses:[]};
}

export async function sharedCourses(
  supabase:SupabaseClient, userId:string, sessionSignal:AbortSignal, request:SharedRequest, signal:AbortSignal,
):Promise<SharedResponse> {
  if (typeof userId !== 'string' || !uuid.test(userId) || !sessionSignal || sessionSignal.aborted ||
      !signal || signal.aborted) throw failed();
  const args = parameters(request);
  // The panel may retire independently of the login that opened it.
  const operation = new AbortController();
  const cancel = () => operation.abort();
  sessionSignal.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  try {
    // The RPC identifies the caller only from Auth. Pin the verified bearer
    // even if the SDK changes accounts while preparing its POST.
    const response = await withRequestDeadline(async inner => {
      async function bearer() {
        const {data,error} = await supabase.auth.getSession();
        const session = data.session;
        if (inner.aborted || error || session?.user?.id !== userId || !matchesRaceSession(sessionSignal, session) ||
            typeof session.expires_at !== 'number' || !Number.isFinite(session.expires_at) ||
            session.expires_at*1000 <= Date.now()) throw failed();
        return session.access_token;
      }
      const token = await bearer();
      if (inner.aborted) throw failed();
      const verified = await supabase.auth.getUser(token);
      if (inner.aborted || verified.error || verified.data.user?.id !== userId ||
          token !== await bearer() || inner.aborted) throw failed();
      const result = await supabase.rpc('shared_courses', args)
        .setHeader('Authorization','Bearer '+token).abortSignal(inner);
      if (inner.aborted || token !== await bearer()) throw failed();
      return result;
    }, undefined, operation.signal).catch(()=>{ throw failed(); });
    if (operation.signal.aborted) throw failed();
    const {status,data,error} = response;
    if (status === 404 && data === null && error?.code === 'PGRST202') throw new SharedCoursesUnavailable();
    if (status !== 200 || error !== null) throw failed();
    return decode(data,args);
  } finally {
    sessionSignal.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}
