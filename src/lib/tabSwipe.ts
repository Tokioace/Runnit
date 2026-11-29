export const MAIN_TAB_PATHS = ['/home', '/map', '/stats', '/leaderboard', '/profile'] as const;

export function swipeDestination(path: string, width: number, dx: number, dy: number, ms: number): string | null {
  const index = MAIN_TAB_PATHS.findIndex(tab => tab === path);
  if (index < 0 || ![width, dx, dy, ms].every(Number.isFinite) || width <= 0 || ms <= 0) return null;
  const distance = Math.abs(dx);
  const map = path === '/map';
  if (distance < width * (map ? .75 : .30) || distance / ms < (map ? 1.2 : .45) ||
      Math.abs(dy) > distance / (map ? 3 : 2)) return null;
  return MAIN_TAB_PATHS[index + (dx < 0 ? 1 : -1)] ?? null;
}
