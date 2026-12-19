import { lazy, Suspense, useMemo, useState, type ComponentType } from 'react';
import { preciseDuelFinish } from '../../lib/raceTimeDisplay';
import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost';
import type { Look } from '../../street/motion/settings';
import type { SprintReplayProps } from '../../street/ui/SprintReplay';
import '../../styles/accountReplay.css';

// React.lazy remembers the first outcome, including a failed asset request.
// Keep that outcome local to this mounted run. Only an explicit retry swaps
// the loader. An ordinary result refresh must preserve the player's clock.
function createPlayer() {
  return lazy<ComponentType<SprintReplayProps & {onRetry: () => void}>>(() =>
    import('../../street/ui/SprintReplay').catch(() => ({
      default: ({onRetry}: {onRetry: () => void}) => <div>
        <p role="status">Die Wiedergabe konnte nicht geladen werden.</p>
        <button type="button" className="aero-button" onClick={onRetry}>Replay erneut laden</button>
      </div>,
    }))
  );
}

function ReplayPanel(props: SprintReplayProps) {
  const [Player, setPlayer] = useState(createPlayer);
  return <Suspense fallback={<p role="status">Wiedergabe lädt …</p>}>
    <Player {...props} onRetry={() => setPlayer(createPlayer)}/>
  </Suspense>;
}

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
    <ReplayPanel key={userId} userId={userId} distance={distance} ms={ms} mode={mode} points={trace.points} ownTime={ownTime}
      preciseFinish={mode === 'duel' && preciseDuelFinish(ms, rivalMs)}
      ghost={mode === 'solo' ? undefined : ghost} rivalLook={mode === 'duel' && ghost ? rivalLook : undefined}/>
  </section>;
}
