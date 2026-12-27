import { useMemo } from 'react';
import { preciseDuelFinish } from '../../lib/raceTimeDisplay';
import { decodeGhost, type SprintGhost } from '../../lib/sprintGhost';
import type { Look } from '../../street/motion/settings';
import { ReplayPanel } from '../../street/ui/ReplayPanel';
import '../../styles/accountReplay.css';

type Props = {
  userId: string;
  distance: number;
  ms: number;
  mode: 'solo' | 'ghost' | 'duel';
  run: SprintGhost;
  ghost?: SprintGhost;
  rivalLook?: Look;
  rivalMs?: number;
  preciseSolo?:boolean;
  privateGhost?:boolean;
  ownTime?: {current:number};
};

// The confirmed run owns the timeline. A peer or Ghost supplies only the comparison lane.
export default function AccountReplay({userId, distance, ms, mode, run, ghost, rivalLook, rivalMs, ownTime, preciseSolo, privateGhost}: Props) {
  const trace = useMemo(() => decodeGhost(distance, run), [distance, run]);
  if (!trace || trace.timeMs !== ms) return null;
  // Start paused, including after a fresh check of a shared replay.
  return <section className="account-replay" aria-label="Rennwiederholung">
    <ReplayPanel key={userId} userId={userId} distance={distance} ms={ms} mode={mode} points={trace.points} ownTime={ownTime}
      preciseTraining={mode === 'solo' ? preciseSolo : mode === 'ghost' && privateGhost}
      preciseFinish={mode === 'duel' && preciseDuelFinish(ms, rivalMs)}
      ghost={mode === 'solo' ? undefined : ghost} rivalLook={mode === 'duel' && ghost ? rivalLook : undefined}/>
  </section>;
}
