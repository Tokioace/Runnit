import { useEffect, useMemo, useRef } from 'react';
import { getEffectsVolume, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio';
import { getCoach, readPref } from './settings';
import { courseBends, distanceCue, initialCueState, type RouteComparison, type RouteShape } from './cues';

// Restrict speech to installed local German voices, never send race information
// to a remote TTS service. Text and vibration work independently of voice.
export function localVoices() {
  try {
    return window.speechSynthesis?.getVoices().filter(v => v.localService && /^de(-|_|$)/i.test(v.lang)) || [];
  } catch { return []; }
}
export function speakLocally(userId: string | undefined, text: string) {
  try {
    const voices = localVoices();
    const volume = getEffectsVolume();
    if (!voices.length || !volume || document.hidden || speechSynthesis.speaking || speechSynthesis.pending) return;
    const line = new SpeechSynthesisUtterance(text);
    const zak = getCoach(userId) === 'Zak';
    line.voice = voices[zak && voices.length > 1 ? 1 : 0];
    line.lang = line.voice.lang;
    line.pitch = zak ? 0.9 : 1.05;
    line.volume = volume;
    let active = true;
    line.onend = line.onerror = () => { active = false; };
    speechSynthesis.speak(line);
    return () => {
      if (active) {
        active = false;
        try { speechSynthesis.cancel(); } catch { /* Optional speech */ }
      }
    };
  } catch { return; }
}
export function pulse(pattern: number | number[]) {
  try { if (pattern === 0 || !document.hidden) navigator.vibrate?.(pattern); } catch { /* Unsupported on iOS Safari */ }
}

function ping() {
  try {
    if (!getEffectsVolume()) return;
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
      ctx.removeEventListener('statechange', stop);
      tone.disconnect();
      level.disconnect();
    };
    const stop = () => {
      try { tone.stop(); } catch { /* Already stopped */ }
      cleanup();
    };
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
      stop.current = next.text ? speakLocally(userId, next.text) : ping();
    }
  }, [active, finished, audioEnabled, userId, route, remainingM, deltaSeconds, ghostGapM, recordGhost, bends, progressM]);
}
