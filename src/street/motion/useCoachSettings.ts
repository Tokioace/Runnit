import { nativeHaptic, nativeHapticsAvailable, webVibrationAvailable } from '../../lib/nativeHaptics.ts';
import { useEffect, useState } from 'react';
import { getCoach, readPref, writePref } from './settings';
import { pulse } from './useRaceCoach';

export function useCoachSettings(userId?: string) {
  const [coach, choose] = useState(() => getCoach(userId));
  const [audio, sound] = useState(() => readPref(userId, 'audio') === 'on');
  const [haptic, vibrate] = useState(() => readPref(userId, 'pulse') === 'on');
  const [notice, warn] = useState('');
  useEffect(() => {
    const refresh = () => {
      choose(getCoach(userId));
      sound(readPref(userId, 'audio') === 'on');
      vibrate(readPref(userId, 'pulse') === 'on');
    };
    window.addEventListener('runnit:coach', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('runnit:coach', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [userId]);
  function store(key: string, value: string) {
    const saved = writePref(userId, key, value);
    warn(saved ? '' : 'Einstellung konnte nicht gespeichert werden.');
    return saved;
  }
  const nativeFeedback = nativeHapticsAvailable();
  return {
    hapticLabel: nativeFeedback ? 'Haptik · Reaktion & Ziel' :
      webVibrationAvailable() ? 'Haptik beim Rennen' : null,
    coach, audio, haptic, notice, store,
    chooseCoach(name: 'Zak' | 'Zoe') {
      store('coach', name);
    },
    toggleAudio() {
      store('audio', audio ? 'off' : 'on');
    },
    toggleHaptics() {
      if (!store('pulse', haptic ? 'off' : 'on')) return;
      if (nativeFeedback) {
        if (!haptic) nativeHaptic('preview');
      } else pulse(haptic ? 0 : 45);
    },
  };
}
