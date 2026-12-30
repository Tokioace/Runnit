/** Screen-space grouping is visual only: it never changes a race's
 * real longitude/latitude or replaces its original event ID. */
type ProjectedRun = {
  index: number;
  x: number;
  y: number;
  isOwn: boolean;
  isDemo: boolean;
};
type RunGroup = {
  anchor: number;
  members: number[];
  demoCount: number;
  realCount: number;
  hasOwn: boolean;
};

/** The flag and group have 44 CSS pixel touch targets, even at low zoom. */
export function runMarkerSpacing(scale: number): number {
  return Math.max(44, Math.min(48, 14 + scale * 42));
}

/** Groups icons that would overlap on a phone. Each member stays tied to its
 * original geographic position; only the anchor draws a count badge. */
export function groupOverlappingRuns(
  items: readonly ProjectedRun[], spacing = 44,
): RunGroup[] {
  if (!Number.isFinite(spacing) || spacing <= 0) return [];
  const groups: Array<{ origin: ProjectedRun; members: ProjectedRun[] }> = [];
  const groupFor = (item: ProjectedRun) => {
    if (!Number.isFinite(item.x) || !Number.isFinite(item.y)) return;
    let match = groups.find(group =>
      Math.hypot(group.origin.x - item.x, group.origin.y - item.y) < spacing);
    if (!match) {
      match = { origin: item, members: [] };
      groups.push(match);
    }
    return match;
  };
  // Reserve the host's actual anchor before grouping, so a badge can't
  // jump onto the next flag. Keep members in source order without chaining.
  for (const item of items) if (item.isOwn) groupFor(item);
  for (const item of items) groupFor(item)?.members.push(item);
  return groups.map(group => ({
    anchor: group.origin.index,
    members: group.members.map(item => item.index),
    demoCount: group.members.filter(item => item.isDemo).length,
    realCount: group.members.filter(item => !item.isDemo).length,
    hasOwn: group.origin.isOwn,
  }));
}
