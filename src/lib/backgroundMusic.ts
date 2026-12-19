import { sharedRaceAudioContext } from './arcadeRaceAudio';

type RaceMusicPhase = 'menu' | 'countdown' | 'running';
const owners = new Map<symbol, RaceMusicPhase>();
let source = '/system-rock.mp3';
const FADE_OUT_SECONDS = 2;
const FADE_IN_SECONDS = 3;
let enabled = true;
let volume = 0.02;
// Reset the previous beta volume once; subsequent slider choices persist.
const VOLUME_KEY = 'runnit:music-volume-v2';
try {
  enabled = localStorage.getItem('runnit:music-enabled') !== '0';
  const stored = localStorage.getItem(VOLUME_KEY);
  if (stored !== null && Number.isFinite(Number(stored))) volume = Math.max(0, Math.min(1, Number(stored)));
} catch { /* Optional preferences. */ }
let player: HTMLAudioElement | null = null;
let gain: GainNode | null = null;
let context: AudioContext | null = null;
let active = false;
let unlocked = false;
let pending: object | null = null;
let pauseTimer: ReturnType<typeof setTimeout> | undefined;
let ramp = { from: 0, to: 0, start: 0, end: 0 };

function phase(): RaceMusicPhase {
  if ([...owners.values()].includes('running')) return 'running';
  return [...owners.values()].includes('countdown') ? 'countdown' : 'menu';
}
function mayPlay() {
  return active && enabled && volume > 0 && document.visibilityState === 'visible' && phase() === 'menu';
}
function clearPause() {
  if (pauseTimer !== undefined) clearTimeout(pauseTimer);
  pauseTimer = undefined;
}
function setGain(to: number, duration: number) {
  if (!gain || !context || context.state === 'closed') return;
  const now = context.currentTime;
  const progress = ramp.end > ramp.start ? Math.max(0, Math.min(1, (now - ramp.start) / (ramp.end - ramp.start))) : 1;
  const from = ramp.from + (ramp.to - ramp.from) * progress;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(duration ? from : to, now);
  if (duration) gain.gain.linearRampToValueAtTime(to, now + duration);
  ramp = { from: duration ? from : to, to, start: now, end: now + duration };
}
function stopNow() {
  // pause() can reject an outstanding play promise later. Retire that
  // attempt before stopping so it cannot change a subsequent playback.
  pending = null;
  clearPause();
  setGain(0, 0);
  player?.pause();
}
function reconcile() {
  if (!active || !enabled || volume === 0 || document.visibilityState !== 'visible' || phase() === 'running') {
    stopNow();
    return;
  }
  if (phase() === 'countdown') {
    if (!player || player.paused || pauseTimer !== undefined) return;
    setGain(0, FADE_OUT_SECONDS);
    pauseTimer = setTimeout(() => { pauseTimer = undefined; if (!mayPlay()) stopNow(); }, FADE_OUT_SECONDS * 1000);
    return;
  }
  clearPause();
  if (!player || !unlocked) return;
  // An HTML element may still be playing while iOS has suspended its audio
  // graph. Recover in the menu transition itself, not only on another tap.
  if (context?.state === 'closed') { activate(); return; }
  if (context && context.state !== 'running') {
    try {
      sharedRaceAudioContext(); // reassert the existing ambient mute policy
      void context.resume().catch(() => {});
    } catch { /* Optional audio; the next gesture can retry. */ }
  }
  if (!player.paused) {
    if (ramp.to !== volume) setGain(volume, FADE_IN_SECONDS);
    return;
  }
  if (pending) return;
  const attempt = {};
  pending = attempt;
  const failed = () => {
    if (pending !== attempt) return;
    unlocked = false;
    stopNow();
  };
  try {
    void player.play().then(() => {
      if (pending !== attempt) return;
      if (mayPlay()) setGain(volume, FADE_IN_SECONDS);
      else stopNow();
    }).catch(failed).finally(() => { if (pending === attempt) pending = null; });
  } catch { failed(); }
}
function activate() {
  if (!mayPlay()) return;
  try {
    const ctx = sharedRaceAudioContext();
    if (!ctx) return;
    if (!player || context !== ctx) {
      // A closed shared context cannot be resumed. Rebuild only its retired
      // media graph, leaving exactly one current looping element.
      stopNow();
      // A URL in the constructor starts preloading even if autoplay is
      // blocked. Let play() request the track when the browser permits it.
      const element = new Audio();
      element.preload = 'none';
      element.loop = true;
      element.src = source;
      const node = ctx.createGain();
      node.gain.value = 0;
      ctx.createMediaElementSource(element).connect(node).connect(ctx.destination);
      context = ctx;
      player = element;
      gain = node;
      ramp = { from: 0, to: 0, start: 0, end: 0 };
    }
    // Reconcile invokes resume and play synchronously in the gesture when
    // required by the browser; it also handles non-gesture menu recovery.
    unlocked = true;
    reconcile();
  } catch { stopNow(); }
}
// The Street experiment supplies its own composition before the first mount.
export function configureLobby(track = source, defaultLevel = volume) {
  if (active || player) return;
  source = track;
  try { if (localStorage.getItem(VOLUME_KEY) === null) volume = defaultLevel; }
  catch { volume = defaultLevel; }
}
export function mountBackgroundMusic() {
  active = true;
  const visibility = () => { if (document.visibilityState !== 'visible') stopNow(); else reconcile(); };
  document.addEventListener('visibilitychange', visibility);
  document.addEventListener('click', activate, true);
  document.addEventListener('touchend', activate, true);
  window.addEventListener('pagehide', stopNow);
  window.addEventListener('pageshow', visibility);
  // Start at zero gain as soon as the app mounts; keep gesture fallback.
  activate();
  return () => {
    active = false;
    stopNow();
    document.removeEventListener('visibilitychange', visibility);
    document.removeEventListener('click', activate, true);
    document.removeEventListener('touchend', activate, true);
    window.removeEventListener('pagehide', stopNow);
    window.removeEventListener('pageshow', visibility);
  };
}
export function setRaceMusicPhase(owner: symbol, next: RaceMusicPhase) {
  if (owners.get(owner) === next) return;
  owners.set(owner, next);
  if (active && !player && next === 'menu') { activate(); return; }
  reconcile();
}
export function releaseRaceMusic(owner: symbol) {
  owners.delete(owner);
  reconcile();
}
export function getMusicPreferences() { return { enabled, volume }; }
export function setMusicPreferences(next: { enabled: boolean; volume: number }) {
  enabled = next.enabled;
  if (Number.isFinite(next.volume)) volume = Math.max(0, Math.min(1, next.volume));
  try {
    localStorage.setItem('runnit:music-enabled', enabled ? '1' : '0');
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {}
  if (enabled && !unlocked) activate();
  else reconcile();
}

export function lobbyPosition() {
  const running = !!player && !player.paused && context?.state === 'running' && mayPlay();
  return { running, second: Math.floor(player?.currentTime || 0) };
}
