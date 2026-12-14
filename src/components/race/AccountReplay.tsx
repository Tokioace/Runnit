import { lazy, Suspense, useMemo, useState } from 'react';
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
};

// Only the just-confirmed run. Never substitute a personal best or a rival's trace.
export default function AccountReplay({userId, distance, ms, mode, run}: Props) {
  const [open, setOpen] = useState(false);
  const trace = useMemo(() => decodeGhost(distance, run), [distance, run]);
  if (!trace || trace.timeMs !== ms) return null;
  return <details className="account-replay" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Rennwiederholung</summary>
    {open && <Suspense fallback={<p role="status">Wiedergabe lädt …</p>}>
      <SprintReplay userId={userId} distance={distance} ms={ms} mode={mode} points={trace.points}/>
    </Suspense>}
  </details>;
}
