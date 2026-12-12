import { useEffect, useState } from 'react';
import { getCoach, readPref, writePref } from './settings';
import { localVoices, pulse } from './useRaceCoach';

export function useCoachSettings(userId?: string) {
  const [coach, choose] = useState(() => getCoach(userId));
  const [audio, sound] = useState(() => readPref(userId, 'audio') === 'on');
  const [haptic, vibrate] = useState(() => readPref(userId, 'pulse') === 'on');
  const [voices, hasVoice] = useState(false);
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
  useEffect(() => {
    const sync = () => hasVoice(Boolean(localVoices().length));
    sync();
    window.speechSynthesis?.addEventListener?.('voiceschanged', sync);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', sync);
  }, []);
  return {
    coach, audio, haptic, voices, notice, store,
    chooseCoach(name: 'Zak' | 'Zoe') {
      store('coach', name);
    },
    toggleAudio() {
      store('audio', audio ? 'off' : 'on');
    },
    toggleHaptics() {
      if (!store('pulse', haptic ? 'off' : 'on')) return;
      pulse(haptic ? 0 : 45);
    },
  };
}
