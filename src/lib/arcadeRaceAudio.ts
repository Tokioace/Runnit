/**
 * Short original arcade SFX, generated with Web Audio (no borrowed recordings).
 * Audio is unlocked by a real user tap on READY / TON AN.
 * Countdown timing uses the caller's monotonic GO deadline when available.
 */
import type { CountdownAudioStop } from './countdownAudioSession';

let context: AudioContext | null = null;
let isMuted = false;

/** WebKit may choose playback for HTML media even when routed through Web Audio.
 * Explicitly request ambient output so iOS applies its system mute policy. */
function respectSystemSilentMode() {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'ambient') session.type = 'ambient';
  } catch { /* Older WebKit and other browsers may not expose Audio Session. */ }
}

export function sharedRaceAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioApi = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioApi) return null;
  respectSystemSilentMode();
  try {
    if (!context || context.state === 'closed') context = new AudioApi();
    return context;
  } catch { return null; }
}

function audio(): AudioContext | null {
  return isMuted || effectsVolume === 0 ? null : sharedRaceAudioContext();
}

let effectsVolume = 1;
try {
  const saved = localStorage.getItem('runnit:sfx-volume');
  if (saved !== null && Number.isFinite(Number(saved))) effectsVolume = Math.max(0, Math.min(1, Number(saved)));
} catch { /* Storage is optional. */ }
export function raceSoundAllowed() { return !isMuted && effectsVolume > 0; }
export function getEffectsVolume() { return effectsVolume; }
// Long-lived Street voices and crowd previews can already be scheduled
// when the slider moves. Observers do not create or unlock any audio.
const effectsListeners = new Set<(volume: number) => void>();
export function observeEffectsVolume(listener: (volume: number) => void) {
  effectsListeners.add(listener);
  return () => { effectsListeners.delete(listener); };
}
function notifyEffectsVolume() {
  for (const listener of effectsListeners) {
    try { listener(isMuted ? 0 : effectsVolume); } catch { /* Optional audio may have been retired. */ }
  }
}
export function setEffectsVolume(value: number) {
  if (!Number.isFinite(value)) return;
  effectsVolume = Math.max(0, Math.min(1, value));
  try { localStorage.setItem('runnit:sfx-volume', String(effectsVolume)); } catch {}
  notifyEffectsVolume();
}

export function setRaceAudioMuted(muted: boolean) {
  isMuted = muted;
  notifyEffectsVolume();
}

/** Call synchronously from the user's tap (iOS Safari gesture policy). */
export async function unlockRaceAudio(): Promise<boolean> {
  const ctx = audio();
  if (!ctx) return false;
  try {
    // resume() is invoked before the first await, inside the user gesture.
    if (ctx.state !== 'running') await ctx.resume();
    return ctx.state === 'running' && !isMuted;
  } catch { return false; }
}

type Stop = () => void;

// Optional audio layer owned by the Street client. It only receives the
// existing Web Audio deadline and cannot move GO or the race handoff.
type StartVoice = (ctx: AudioContext, goAt: number, words: 0 | 1 | 2) => Stop | undefined;
let startVoice: StartVoice | undefined;
export function registerStartVoice(voice: StartVoice) {
  startVoice = voice;
  return () => { if (startVoice === voice) startVoice = undefined; };
}

/** A paused audio clock must not replay old race sounds after recovery. */
function watchAudioInterruption(ctx: AudioContext, retire: Stop): Stop {
  const onStateChange = () => { if (ctx.state !== 'running') retire(); };
  ctx.addEventListener?.('statechange', onStateChange);
  return () => ctx.removeEventListener?.('statechange', onStateChange);
}

function tone(ctx: AudioContext, at: number, duration: number, startHz: number, endHz: number,
  level = 0.14, wave: OscillatorType = 'sawtooth', onEnded?: Stop, finishBus?: GainNode): Stop {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(startHz, at);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endHz), at + duration);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * (finishBus ? 1 : effectsVolume)), at + Math.min(0.018, duration / 3));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(gain).connect(finishBus ?? ctx.destination);
  oscillator.start(at);
  try {
    oscillator.stop(at + duration + 0.01);
  } catch (error) {
    // A source that started but could not schedule its stop must be retired.
    try { oscillator.stop(); } catch {}
    throw error;
  }
  if (onEnded) oscillator.onended = onEnded;
  return () => { try { oscillator.stop(); } catch {} };
}

/** Ten warning beeps, then one long green-light GO sound. */
export function scheduleArcadeStartSfx(startsAt: number, monotonicDeadline?: number, retry = false): CountdownAudioStop | null {
  const deadline = monotonicDeadline ?? startsAt;
  // Scheduling and cleanup must agree on the same clock domain. Retain the
  // wall-clock fallback for legacy callers without a monotonic deadline.
  const now = monotonicDeadline === undefined ? () => Date.now() : () => performance.now();
  if (!Number.isFinite(deadline)) return null;
  const ctx = audio();
  if (!ctx || ctx.state !== 'running') return null;
  const warnings: Stop[] = [];
  const go: Stop[] = [];
  // One clock sample for the entire plan. Building warning nodes takes
  // time and must not push the start signal past the original deadline.
  const audioNow = ctx.currentTime;
  const secondsUntilStart = (deadline - now()) / 1000;
  const goAt = audioNow + Math.max(0, secondsUntilStart);
  let words: 0 | 1 | 2 = 0;
  // Once GO is outside the scheduler's grace window there is no plan.
  // Never publish an empty stop handle as an armed start signal.
  if (!Number.isFinite(secondsUntilStart) || secondsUntilStart < -0.08 || (retry && secondsUntilStart <= 0)) return null;
  try {
    for (const [remaining, frequency] of [[10, 460], [9, 480], [8, 500], [7, 520], [6, 540], [5, 560], [4, 580], [3, 620], [2, 720], [1, 820]] as const) {
      const delay = secondsUntilStart - remaining;
      // A replacement plan can land on the very beat already played by
      // the old clock. Leave that boundary silent and use the next beat.
      if (delay < -0.08) continue;
      if (retry && delay <= 0.15) continue;
      const at = audioNow + Math.max(0, delay);
      if (at < ctx.currentTime - 0.08) continue;
      if (words === 0 && (remaining === 1 || remaining === 2)) words = remaining;
      warnings.push(tone(ctx, at, 0.16, frequency, frequency * 1.05, remaining > 3 ? 0.12 : 0.16, 'square'));
    }
    if (goAt < ctx.currentTime - 0.08 || (retry && goAt <= ctx.currentTime)) {
      warnings.forEach(stop => stop());
      return null;
    }
    go.push(tone(ctx, goAt, 0.65, 950, 1450, 0.18, 'sawtooth'));
    go.push(tone(ctx, goAt + 0.025, 0.6, 475, 725, 0.09, 'triangle'));
  } catch {
    [...warnings, ...go].forEach(stop => stop());
    return null;
  }
  if (startVoice) {
    try {
      const stop = startVoice(ctx, goAt, words);
      if (stop) go.push(stop);
    } catch { /* The warning tones and GO remain independent. */ }
  }
  let current = true;
  const inSync = () => {
    const drift = (ctx.currentTime - goAt) * 1000 - (now() - deadline);
    // Predict the existing handoff limits at the nominal GO instant.
    return drift >= -80 && drift <= 150;
  };
  const retire: CountdownAudioStop = (preserveGo = false) => {
    if (!current) return;
    current = false;
    removeInterruption();
    warnings.forEach(stop => stop());
    const elapsed = now() - deadline;
    // Only an explicit successful handoff may let the bounded GO sound finish.
    // Do not leave a suspended or substantially delayed audio clock armed.
    const audioElapsed = (ctx.currentTime - goAt) * 1000;
    const onTime = elapsed >= 0 && elapsed <= 700 && audioElapsed >= -80 &&
      Math.abs(audioElapsed - elapsed) <= 150;
    if (!preserveGo || isMuted || ctx.state !== 'running' || !onTime) {
      go.forEach(stop => stop());
    }
  };
  retire.isCurrent = () => current;
  retire.inSync = inSync;
  const removeInterruption = watchAudioInterruption(ctx, retire);
  return retire;
}

/** Sharp finish chime plus a short synthetic crowd-shaped noise swell. */
export function playArcadeFinishSfx(): void {
  if (typeof document !== 'undefined' && document.hidden) return;
  const ctx = audio();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime + 0.01;
  const chimes: Stop[] = [];
  let remaining = 0;
  let bus: GainNode | undefined;
  let release: Stop = () => {};
  const ended = () => { if (--remaining === 0) release(); };
  try {
    // A single fader follows the effects slider without rewriting the envelopes.
    bus = ctx.createGain();
    bus.gain.value = effectsVolume;
    bus.connect(ctx.destination);
    chimes.push(tone(ctx, now, 0.65, 1100, 1900, 0.19, 'square', ended, bus));
    remaining++;
    chimes.push(tone(ctx, now + 0.14, 0.8, 760, 1300, 0.10, 'triangle', ended, bus));
    remaining++;
  } catch {
    chimes.forEach(stop => stop());
    bus?.disconnect?.();
    return; // Optional audio must never interrupt the result or its persistence.
  }
  let stopNoise: Stop | undefined;
  try {
    const duration = 1.8;
    const samples = Math.round(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, samples, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    // Deterministic unvoiced cheering texture; no audio assets or samples.
    let seed = 23491;
    for (let i = 0; i < samples; i++) {
      seed = (seed * 16807) % 2147483647;
      const t = i / ctx.sampleRate;
      const pulse = 0.62 + 0.38 * Math.sin(2 * Math.PI * 7 * t);
      channel[i] = ((seed / 2147483647) * 2 - 1) * pulse;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(740, now + 0.15);
    filter.frequency.linearRampToValueAtTime(1500, now + duration);
    filter.Q.value = 0.7;
    const volume = ctx.createGain();
    volume.gain.setValueAtTime(0.0001, now + 0.12);
    volume.gain.linearRampToValueAtTime(0.20, now + 0.52);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    noise.connect(filter).connect(volume).connect(bus);
    noise.start(now + 0.12);
    try {
      noise.stop(now + duration + 0.01);
    } catch (error) {
      try { noise.stop(); } catch {}
      throw error;
    }
    noise.onended = ended;
    remaining++;
    stopNoise = () => { try { noise.stop(); } catch {} };
  } catch { /* Silent fallback on unavailable audio hardware. */ }
  // Even if optional crowd noise failed, the chimes still have a lifetime.
  // Do not resume or replay a finish sound after an interruption.
  const retire = () => {
    release();
    chimes.forEach(stop => stop());
    stopNoise?.();
  };
  const hidden = () => { if (document.hidden) retire(); };
  const removeInterruption = watchAudioInterruption(ctx, retire);
  const unsubscribe = observeEffectsVolume(volume => {
    if (!volume) retire();
    else if (bus) bus.gain.value = volume;
  });
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', hidden);
  window.addEventListener?.('pagehide', retire);
  release = () => {
    release = () => {};
    removeInterruption();
    unsubscribe();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', hidden);
    window.removeEventListener?.('pagehide', retire);
    bus?.disconnect?.();
  };
}
