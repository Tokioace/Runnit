import { lazy, Suspense, useMemo } from 'react';
import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost';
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
};

// The confirmed run owns the timeline. A peer or Ghost supplies only the comparison lane.
export default function AccountReplay({userId, distance, ms, mode, run, ghost}: Props) {
  const trace = useMemo(() => decodeGhost(distance, run), [distance, run]);
  if (!trace || trace.timeMs !== ms) return null;
  // V172 starts paused at the line. Only expanding the theater loads 3D.
  return <section className="account-replay" aria-label="Rennwiederholung">
    <Suspense fallback={<p role="status">Wiedergabe lädt …</p>}>
      <SprintReplay userId={userId} distance={distance} ms={ms} mode={mode} points={trace.points}
        ghost={mode === 'solo' ? undefined : ghost}/>
    </Suspense>
  </section>;
}
