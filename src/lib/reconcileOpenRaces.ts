/** Merge a refreshed set of discovered open races without jumping the list.
 * A confirmed locally hosted open race is retained until the host leaves or
 * realtime reports cancellation/match. Never mutate a previous array. */
type IdentifiedRace = { id: string; hostUserId?: string };
export function reconcileOpenRaces<T extends IdentifiedRace>(
  previous: readonly T[], discovered: readonly T[], ownHostId: string,
): T[] {
  const incoming = new Map(discovered.map(run => [run.id, run]));
  // An unresolved session must never make anonymous/stale markers look locally hosted.
  const own = ownHostId.trim()
    ? previous.filter(run => run.hostUserId === ownHostId && !run.id.startsWith('demo-run-'))
    : [];
  for (const race of own) if (!incoming.has(race.id)) incoming.set(race.id, race);
  const kept = previous.flatMap(run => {
    const latest = incoming.get(run.id);
    if (!latest) return [];
    incoming.delete(run.id);
    return [latest];
  });
  return [...kept, ...incoming.values()];
}

/** Keep the state reference on an irrelevant/repeated retirement event.
 * Remove all matching IDs, including legacy duplicate markers. */
export function removeRaceById<T extends IdentifiedRace>(previous: T[], id: string): T[] {
  return previous.some(run => run.id === id) ? previous.filter(run => run.id !== id) : previous;
}

/** All fields consumed by the local, regional and hosted marker feeds.
 * Null and undefined deliberately remain distinct for nullable fields. */
type DiscoveryRaceSnapshot = IdentifiedRace & {
  hostUsername?: string;
  reservedPost?: number;
  distanceMeters?: number;
  location?: { lat: number; lng: number } | null;
  createdAt?: string | null;
  expiresAt?: string | null;
  targetDistanceM?: number;
};

function sameRaceSnapshot(old: DiscoveryRaceSnapshot, updated: DiscoveryRaceSnapshot): boolean {
  if (old === updated) return true;
  return old.id === updated.id &&
    old.hostUserId === updated.hostUserId &&
    old.hostUsername === updated.hostUsername &&
    old.reservedPost === updated.reservedPost &&
    Object.is(old.distanceMeters, updated.distanceMeters) &&
    (old.location === updated.location || (!!old.location && !!updated.location &&
      Object.is(old.location.lat, updated.location.lat) &&
      Object.is(old.location.lng, updated.location.lng))) &&
    old.createdAt === updated.createdAt &&
    old.expiresAt === updated.expiresAt &&
    Object.is(old.targetDistanceM, updated.targetDistanceM);
}

/** Apply a confirmed snapshot without invalidating unchanged React state.
 * Keep incoming order, changes and removals; no cache or stale-data fallback. */
export function retainRaceSnapshot<T extends DiscoveryRaceSnapshot>(previous: T[], next: T[]): T[] {
  return previous.length === next.length &&
    previous.every((row, index) => sameRaceSnapshot(row, next[index])) ? previous : next;
}

/** Preserve display order and state identity for an identical notification.
 * The caller still owns expiry, authorization, GPS and retirement guards. */
export function upsertRealtimeOpenRace<T extends DiscoveryRaceSnapshot>(previous: T[], updated: T): T[] {
  const index = previous.findIndex(run => run.id === updated.id);
  if (index < 0) return [...previous, updated];
  if (sameRaceSnapshot(previous[index], updated)) return previous;
  const next = [...previous];
  next[index] = updated;
  return next;
}
