import { saveDraft } from './sessionCourses.ts';
import { isSprintDistance, type SprintDistance } from './sprintDistance.ts';
import { meters, validPoint } from '../street/geometry.ts';
import { sprintFinish, type Track } from '../street/ui/sprintLocations.ts';

// Keep the runout for inspection on the map only. Neither the runner's
// position nor a track provider ID belongs in the route URL or storage.
export function saveTrackDraft(session:AbortSignal,track:Track,distance:SprintDistance) {
  if (session.aborted || !isSprintDistance(distance) || !validPoint(track.start) || !validPoint(track.end) ||
      !Number.isFinite(track.length) || track.length > 500 || track.length < distance+20 ||
      track.length !== meters(track.start,track.end)) throw Error('Bahn erneut prüfen.');
  const title=track.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim() || 'Laufbahn';
  const name=(distance+' m · '+title).slice(0,64).replace(/[\ud800-\udbff]$/,'').trim();
  return saveDraft(session,name,[track.start,sprintFinish(track,distance)]);
}
