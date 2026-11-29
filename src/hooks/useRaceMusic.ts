import { useLayoutEffect, useRef } from 'react';
import { releaseRaceMusic, setRaceMusicPhase } from '../lib/backgroundMusic';

/** Both live modes use one music lifecycle. No clocks or measurement changes. */
export function useRaceMusic(phase: 'menu' | 'countdown' | 'running') {
  const owner = useRef(Symbol('race-music'));
  useLayoutEffect(() => {
    const id = owner.current;
    return () => releaseRaceMusic(id);
  }, []);
  useLayoutEffect(() => { setRaceMusicPhase(owner.current, phase); }, [phase]);
}
