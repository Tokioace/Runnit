import { saveDraft } from './sessionCourses.ts';
import type { SprintDistance } from './sprintDistance.ts';
import { sprintFinish, type Track } from '../street/ui/sprintLocations.ts';

// Keep the runout for inspection on the map only. Neither the runner's
// position nor a track provider ID belongs in the route URL or storage.
export function saveTrackDraft(session:AbortSignal,track:Track,distance:SprintDistance) {
  if (session.aborted) throw Error('Sitzung beendet.');
  const finish=sprintFinish(track,distance);
  const title=track.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim() || 'Laufbahn';
  const name=(distance+' m · '+title).slice(0,64).replace(/[\ud800-\udbff]$/,'').trim();
  return saveDraft(session,name,[track.start,finish]);
}
