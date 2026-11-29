import { useEffect, useRef, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MAIN_TAB_PATHS, swipeDestination } from '../lib/tabSwipe';

export function useTabSwipe(path: string, enabled: boolean) {
  const navigate = useNavigate();
  const transition = useRef<{ destination: string; direction: 'next' | 'previous' } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pending = transition.current;
    transition.current = null;
    const root = rootRef.current;
    if (!enabled || !root || pending?.destination !== path) return;
    root.dataset.tabTransition = pending.direction;
    const clear = () => { delete root.dataset.tabTransition; };
    // A bounded cleanup also handles reduced motion and interrupted animations.
    const timer = window.setTimeout(clear, 240);
    return () => { window.clearTimeout(timer); clear(); };
  }, [path, enabled]);
  useEffect(() => {
    if (!enabled || !MAIN_TAB_PATHS.some(tab => tab === path)) return;
    let start: { x: number; y: number; t: number; id: number; width: number } | null = null;
    const blocked = () => Boolean(document.querySelector('[data-swipe-blocked="true"], [role="dialog"], [aria-modal="true"]'));
    const ignored = (target: EventTarget | null) => !(target instanceof Element) ||
      Boolean(target.closest('button,a,input,textarea,select,label,summary,[contenteditable],[role="slider"],[data-no-swipe]'));
    const cancel = () => { start = null; };
    const begin = (e: TouchEvent) => {
      cancel();
      if (e.touches.length !== 1 || blocked() || ignored(e.target)) return;
      const p = e.touches[0];
      const width = document.documentElement.clientWidth;
      // Leave the OS back gesture at both screen edges alone.
      if (p.clientX < 16 || p.clientX > width - 16) return;
      start = { x: p.clientX, y: p.clientY, t: performance.now(), id: p.identifier, width };
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1 || blocked()) return cancel();
      const p = e.touches[0];
      const dx = Math.abs(p.clientX - start.x), dy = Math.abs(p.clientY - start.y);
      if (p.identifier !== start.id || (dy > 20 && dy > dx)) cancel();
    };
    const end = (e: TouchEvent) => {
      const s = start;
      cancel();
      if (!s || blocked() || e.touches.length || e.changedTouches.length !== 1) return;
      const p = e.changedTouches[0];
      if (p.identifier !== s.id || document.documentElement.clientWidth !== s.width) return;
      const next = swipeDestination(path, s.width, p.clientX - s.x, p.clientY - s.y, performance.now() - s.t);
      if (next) {
        transition.current = { destination: next, direction: p.clientX < s.x ? 'next' : 'previous' };
        navigate(next);
      }
    };
    const options = { capture: true, passive: true } as const;
    document.addEventListener('touchstart', begin, options);
    document.addEventListener('touchmove', move, options);
    document.addEventListener('touchend', end, options);
    document.addEventListener('touchcancel', cancel, options);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      document.removeEventListener('touchstart', begin, options);
      document.removeEventListener('touchmove', move, options);
      document.removeEventListener('touchend', end, options);
      document.removeEventListener('touchcancel', cancel, options);
      document.removeEventListener('visibilitychange', cancel);
    };
  }, [path, enabled, navigate]);
  return rootRef;
}
