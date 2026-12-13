import { getEffectsVolume, observeEffectsVolume, raceSoundAllowed, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio';
import type { CoachName } from './Mascot';
import ranges from './voiceRanges.json';

// The clip name is selected locally. Race distances and comparisons never
// appear in a URL. Load one German pack per run, even on a phone without TTS.
export function routeVoice(coach: CoachName) {
  const request = new AbortController();
  const ctx = sharedRaceAudioContext();
  let buffer: AudioBuffer | undefined;
  let active: (() => void) | undefined;
  if (ctx) {
    fetch('/street/voice/' + coach + '-route.mp3', {signal:request.signal})
      .then(async r => { if (!r.ok) throw Error(); return ctx.decodeAudioData(await r.arrayBuffer()); })
      .then(value => { if (!request.signal.aborted) buffer = value; })
      .catch(() => { /* Keep visual feedback and haptics available offline. */ });
  }
  return {
    close() { request.abort(); buffer = undefined; active?.(); },
    play(text: string) {
      // Only a fresh cue may play. Never queue a GPS announcement through a
      // suspended audio context or wait for the pack to finish downloading.
      if (!ctx || !buffer || ctx.state !== 'running' || document.hidden || !raceSoundAllowed()) return;
      const clips: Record<string, number[]> = ranges[coach];
      const parts = cueParts(text);
      if (!parts.length || parts.some(key => !clips[key])) return;
      active?.();
      const nodes: AudioBufferSourceNode[] = [];
      const level = ctx.createGain();
      level.gain.value = getEffectsVolume();
      level.connect(ctx.destination);
      const stop = () => {
        if (active !== stop) return;
        active = undefined;
        unsubscribe();
        ctx.removeEventListener('statechange', stop);
        for (const node of nodes) {
          node.onended = null;
          try { node.stop(); } catch { /* Already ended. */ }
          node.disconnect();
        }
        level.disconnect();
      };
      active = stop;
      const unsubscribe = observeEffectsVolume(volume => {
        if (!volume) stop();
        else level.gain.value = volume;
      });
      ctx.addEventListener('statechange', stop);
      try {
        let start = ctx.currentTime;
        for (const key of parts) {
          const [offset, duration] = clips[key];
          const node = ctx.createBufferSource();
          nodes.push(node);
          node.buffer = buffer;
          node.connect(level);
          node.start(start, offset, duration);
          start += duration;
        }
        nodes[nodes.length - 1].onended = stop;
        return stop;
      } catch { stop(); }
    },
  };
}

function cueParts(text: string) {
  if (text === 'Die geplante Strecke führt gleich nach links.') return ['left'];
  if (text === 'Die geplante Strecke führt gleich nach rechts.') return ['right'];
  const match = /^Noch etwa (\d+) Meter\.(.*)$/.exec(text);
  if (!match) return [];
  const n = Number(match[1]);
  if (!n || n > 50000 || n % 10) return [];
  const parts = [n - n%1000, n%1000 - n%100, n%100].filter(Boolean).map(String);
  const words = ['lead', ...parts, 'unit'];
  if (match[2] === ' Dein Ghost liegt vorne.') words.push('behind');
  if (match[2] === ' Du liegst vorne.') words.push('ahead');
  if (match[2] === ' Du liegst vor dem Rekord-Ghost.') words.push('record');
  return words;
}

// Use the same audio session and volume as the race cues. The caller unlocks
// it directly on a tap and retires the previous clip before changing coaches.
export function narrate(coach: CoachName, clip: string, unavailable: (message: string) => void, finished?: () => void) {
  const request = new AbortController();
  const ctx = sharedRaceAudioContext();
  let player: AudioBufferSourceNode | undefined;
  let volume: GainNode | undefined;
  // Retire pending downloads and decodes too. Unmuting must never replay a stale hint.
  const unsubscribe = observeEffectsVolume(level => {
    if (!level) stop();
    else if (volume) volume.gain.value = level;
  });
  const stop = () => {
    if (request.signal.aborted) return;
    unsubscribe();
    request.abort();
    document.removeEventListener('visibilitychange', stop);
    ctx?.removeEventListener('statechange', stop);
    if (player) {
      player.onended = null;
      player.disconnect();
      try { player.stop(); } catch { /* Already ended. */ }
      player = undefined;
    }
    volume?.disconnect();
    finished?.();
  };
  if (!ctx || document.hidden || !raceSoundAllowed()) {
    unavailable(!raceSoundAllowed() ? 'Rennsignale stumm.' : 'Audio nicht verfügbar.');
    stop();
    return stop;
  }
  document.addEventListener('visibilitychange', stop);
  const read = async () => {
    try {
      const file = await fetch('/street/voice/' + coach + '-' + clip + '.mp3', {signal:request.signal});
      if (!file.ok) throw Error();
      const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
      if (request.signal.aborted || document.hidden) return;
      if (ctx.state !== 'running') {
        unavailable('Tippe auf Wiederholen.');
        stop();
        return;
      }
      volume = ctx.createGain();
      volume.gain.value = getEffectsVolume();
      player = ctx.createBufferSource();
      player.buffer = buffer;
      player.connect(volume).connect(ctx.destination);
      player.onended = stop;
      ctx.addEventListener('statechange', stop);
      player.start();
    } catch {
      if (!request.signal.aborted) unavailable('Stimme nicht geladen.');
      stop();
    }
  };
  void read();
  return stop;
}
