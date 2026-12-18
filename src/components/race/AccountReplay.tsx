import { lazy, Suspense, useMemo } from 'react';
import { preciseDuelFinish } from '../../lib/raceTimeDisplay';
import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost';
import type { Look } from '../../street/motion/settings';
import '../../styles/accountReplay.css';

const SprintReplay = lazy(() => import('../../street/ui/SprintReplay').catch(() => ({
  default: () => <p role="status">Die Wiedergabe konnte nicht geladen werden.</p>,
})));

type Props = {
  userId: string;
  distance: number;
  ms: number;
  mode: 'solo' | 'ghost' | 'duel';
  run: SprintGhost;
  ghost?: SprintGhost;
  rivalLook?: Look;
  rivalMs?: number;
  ownTime?: {current:number};
};

// The confirmed run owns the timeline. A peer or Ghost supplies only the comparison lane.
export default function AccountReplay({userId, distance, ms, mode, run, ghost, rivalLook, rivalMs, ownTime}: Props) {
  const trace = useMemo(() => decodeGhost(distance, run), [distance, run]);
  if (!trace || trace.timeMs !== ms) return null;
  // Start paused, including after a fresh check of a shared replay.
  return <section className="account-replay" aria-label="Rennwiederholung">
    <Suspense fallback={<p role="status">Wiedergabe lädt …</p>}>
      <SprintReplay userId={userId} distance={distance} ms={ms} mode={mode} points={trace.points} ownTime={ownTime}
        preciseFinish={mode === 'duel' && preciseDuelFinish(ms, rivalMs)}
        ghost={mode === 'solo' ? undefined : ghost} rivalLook={mode === 'duel' && ghost ? rivalLook : undefined}/>
    </Suspense>
  </section>;
}
