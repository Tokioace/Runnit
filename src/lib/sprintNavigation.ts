import { dnaTabs } from './rankingPrivacy.ts';
import { SPRINT_DISTANCES } from './sprintDistance.ts';

export function invalidSprintDistance(params: URLSearchParams) {
  const values = params.getAll('distance');
  return values.length > 1 || (values.length === 1 && !SPRINT_DISTANCES.some(m => String(m) === values[0]));
}

/** Reject ambiguous sprint links before mounting a race or forwarding a login.
 * Keep bare public links. Invitations require an explicit, single distance.
 * Never carry a private context or an automatic start flag to the picker. */
export function sprintRouteRedirect(pathname: string, search: string, supportsInvites = true) {
  // React Router also matches encoded segments, mixed case and trailing slashes.
  let path: string;
  try { path = decodeURIComponent(pathname).toLowerCase(); }
  catch { return null; }
  while (path.endsWith('/')) path = path.slice(0, -1);
  const params = new URLSearchParams(search);
  const invalid = invalidSprintDistance(params);
  const reserved = path === '/map' && params.has('private');
  const shared = path === '/ghost-run' && (params.has('post') || params.has('room'));
  if (reserved || shared) {
    // The regular entry has no private-plan or shared-ghost reader.
    // It must not turn a Street-only invitation into a public challenge.
    if (!supportsInvites || invalid || !params.has('distance')) return '/rivals';
    // The private-plan reader is bound to the exact map path. A router
    // alias must never open the public host flow for a private invitation.
    if (reserved && (pathname !== '/map' || params.getAll('private').length !== 1 || params.get('private') !== '1')) return '/rivals';
    if (shared) {
      const post = Number(params.get('post'));
      if (params.getAll('room').length !== 1 || !params.get('room') ||
          params.getAll('post').length !== 1 || !Number.isSafeInteger(post) || post <= 0 ||
          String(post) !== params.get('post')) return '/rivals';
    }
  }
  if (!invalid) return null;
  // Home remembers the chosen pair on mount. Strip the entire rejected
  // link first, including mode. Only Street serves the dashboard at /.
  if (path === '/home' || path === '/coach') return path;
  if (supportsInvites && !path) return '/';
  // Don't carry stale sprint filters into a later tab change or a
  // privacy return. Never rewrite the length of an independent course.
  if (path === '/stats') {
    if (!supportsInvites && (params.get('view')==='week' || params.get('classic')==='1')) return '/stats?view=week';
    if (params.getAll('routes').length===1 && params.get('routes')==='1') return '/stats?routes=1';
    return '/stats';
  }
  if (!supportsInvites && path === '/dna') {
    const tabs = params.getAll('tab');
    return tabs.length===1 && dnaTabs.some(([id])=>id===tabs[0]) ? '/dna?tab='+tabs[0] : '/dna';
  }
  if (!supportsInvites && path === '/profile' && params.get('classic')==='1' && params.get('privacy')==='ranking') {
    return '/profile?classic=1&privacy=ranking';
  }
  if (path === '/leaderboard') return '/leaderboard';
  if (path === '/rivals' || path.startsWith('/community-profile/')) return '/rivals';
  return ['/map', '/ghost-run', '/races', '/demo', '/start'].includes(path) ? '/races' : null;
}
