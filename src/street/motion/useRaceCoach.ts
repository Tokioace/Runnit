import { nativeHaptic, webPulse } from '../../lib/nativeHaptics.ts';
import { useEffect, useMemo, useRef } from 'react';
import { getEffectsVolume, observeEffectsVolume, raceSoundAllowed, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio';
import { getCoach, readPref } from './settings';
import { courseBends, distanceCue, initialCueState, type RouteComparison, type RouteShape } from './cues';

import { routeVoice } from './voice';

export function pulse(pattern: number | number[]) {
  webPulse(pattern);
}

export function ping() {
  try {
    if (!raceSoundAllowed()) return;
    const ctx = sharedRaceAudioContext();
    if (!ctx || ctx.state !== 'running') return;
    const tone = ctx.createOscillator(), level = ctx.createGain(), start = ctx.currentTime;
    tone.frequency.value = 1400;
    level.gain.setValueAtTime(0.0001, start);
    level.gain.exponentialRampToValueAtTime(0.085 * getEffectsVolume() + 0.0001, start + 0.012);
    level.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
    tone.connect(level).connect(ctx.destination);
    let retired = false;
    const cleanup = () => {
      if (retired) return;
      retired = true;
      unsubscribe();
      ctx.removeEventListener('statechange', stop);
      tone.disconnect();
      level.disconnect();
    };
    const stop = () => {
      if (retired) return;
      try { tone.stop(); } catch { /* Already stopped */ }
      cleanup();
    };
    const unsubscribe = observeEffectsVolume(volume => { if (!volume) stop(); });
    ctx.addEventListener('statechange', stop);
    tone.onended = cleanup;
    try {
      tone.start(start);
      tone.stop(start + 0.12);
    } catch { stop(); return; }
    return stop;
  } catch { return; }
}

type RaceCue = RouteComparison & RouteShape & {
  userId?: string;
  active: boolean;
  remainingM: number | null;
  deltaSeconds?: number | null;
  finished?: boolean;
  audioEnabled?: boolean;
  route?: boolean;
};
export function useRaceCoach({
  userId, active, remainingM, deltaSeconds, ghostGapM, recordGhost, routePoints, routeDistances, progressM,
  finished = false, audioEnabled = true, route = false,
}: RaceCue) {
  const bends = useMemo(() => {
    if (!route || !active || readPref(userId, 'audio') !== 'on' || readPref(userId, 'bends') !== 'on') return;
    return courseBends(routePoints, routeDistances);
  }, [route, active, userId, routePoints, routeDistances]);
  const voice = useRef<ReturnType<typeof routeVoice>>();
  useEffect(() => {
    if (!route || finished || readPref(userId, 'audio') !== 'on') return;
    voice.current = routeVoice(getCoach(userId));
    return () => { voice.current?.close(); voice.current = undefined; };
  }, [route, finished, userId]);
  const cue = useRef(initialCueState());
  const stop = useRef<() => void>();
  const haptics = useRef(false), sound = useRef(false);
  useEffect(() => {
    if (!active && !finished) return;
    const cancel = () => {
      stop.current?.();
      stop.current = undefined;
      cue.current.paused = true;
      if (haptics.current) pulse(0);
    };
    cue.current = initialCueState();
    sound.current = readPref(userId, 'audio') === 'on';
    haptics.current = readPref(userId, 'pulse') === 'on';
    // No native impact during GPS/IMU collection. Sprint and duel
    // feedback belongs to the result celebration after measurement.
    if (haptics.current && route && finished) nativeHaptic('finish');
    if (haptics.current) pulse(finished ? [90, 60, 90] : 100);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      document.removeEventListener('visibilitychange', cancel);
      cancel();
    };
  }, [active, finished, userId, route]);
  useEffect(() => {
    if (!active || finished || document.hidden) return;
    if (!audioEnabled || !Number.isFinite(remainingM) || remainingM === null || remainingM <= 0) stop.current?.();
    if (!sound.current && !haptics.current) return;
    const next = distanceCue(cue.current, performance.now(), route, remainingM, deltaSeconds,
      { ghostGapM, recordGhost, bends: audioEnabled ? bends : undefined, progressM });
    if (!next) return;
    if (haptics.current) pulse(next.pulse);
    if (sound.current && audioEnabled) {
      stop.current?.();
      stop.current = next.text ? voice.current?.play(next.text) : ping();
    }
  }, [active, finished, audioEnabled, userId, route, remainingM, deltaSeconds, ghostGapM, recordGhost, bends, progressM]);
}
