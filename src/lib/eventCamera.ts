import type { Map as GLMap } from 'maplibre-gl';
import { rememberSkyline } from './mapSkyline.ts';

type Destination = [number, number];
type Arrival = (back: () => void) => void;

// Only the viewer travels. This controller never reads or writes a GPS fix,
// a runner marker, or the selected start point.
export function createEventCamera(map: GLMap) {
  let cancel: (() => void) | undefined;

  function visit(position: Destination, button: HTMLButtonElement, arrive: Arrival) {
    cancel?.();
    map.stop();
    const restoreBuildings = rememberSkyline(map);
    const origin = {
      center: map.getCenter(), zoom: map.getZoom(),
      pitch: map.getPitch(), bearing: map.getBearing(),
    };
    const container = map.getContainer();
    const {clientWidth, clientHeight} = container;
    const rect = container.getBoundingClientRect();
    const top = (document.querySelector('.runnit-arcade-map-switch')?.getBoundingClientRect().bottom ?? rect.top) - rect.top;
    // A short landscape map has room beside the light, not above it.
    const sideCard = window.matchMedia('(orientation: landscape) and (max-height: 490px)').matches;
    const phone = window.matchMedia('(max-width: 650px)').matches;
    const targetX = clientWidth * (sideCard ? .63 : .5);
    const targetY = sideCard ? (clientHeight + top) / 2 + 23 : phone
      ? Math.min(clientHeight - 100, Math.max(top + 108, clientHeight * .46))
      : Math.min(clientHeight - 82, Math.max(top + 285, clientHeight * .68));
    const offset: Destination = [targetX - clientWidth / 2, targetY - clientHeight / 2];
    const zoom = Math.min(map.getMaxZoom(), Math.max(origin.zoom, Math.min(18, Math.max(17.45, origin.zoom + .95))));
    const pitch = origin.pitch > 0 ? Math.min(origin.pitch, 65) : 0;
    const distance = map.project(position).dist(map.project(origin.center));
    const framingMatches = () => Math.abs(map.getZoom() - zoom) < .02 &&
      Math.abs(map.getPitch() - pitch) < .1 && Math.abs(map.getBearing() - origin.bearing) < .1;
    const atDestination = () => {
      const point = map.project(position);
      return framingMatches() && Math.abs(point.x - targetX) < 3 && Math.abs(point.y - targetY) < 3;
    };
    // Both legs can be interrupted by a tab switch, an explicit locate or
    // app suspension. Only the outbound flight may open the event card.
    function fly(options: Parameters<GLMap['flyTo']>[0], onArrival?: () => void) {
      const release = () => {
        cancel = undefined;
        if (onArrival) button.classList.remove('is-approaching');
        map.off('moveend', finish);
        document.removeEventListener('visibilitychange', stop);
        document.removeEventListener('pause', stop);
      };
      const stop = () => {
        if (cancel !== stop) return;
        release();
        map.stop();
      };
      const finish = () => {
        // MapLibre also sends moveend when a gesture interrupts a flight.
        if (cancel !== stop) return;
        release();
        if (onArrival && !document.hidden && atDestination()) onArrival();
      };
      cancel = stop;
      if (onArrival) button.classList.add('is-approaching');
      document.addEventListener('visibilitychange', stop);
      document.addEventListener('pause', stop);
      map.on('moveend', finish);
      // MapLibre automatically uses an instant ease for reduced motion.
      map.flyTo(options);
    }
    const open = () => {
      // Rotating the phone changes the event's screen position without a
      // pan. Compare both camera centers in the current viewport on close.
      const landed = map.getCenter();
      arrive(() => {
        if (cancel || map.isMoving() || !framingMatches() ||
            map.project(landed).dist(map.project(map.getCenter())) >= 3) return;
        restoreBuildings?.();
        fly({...origin, duration: 720});
      });
    };
    fly({center: position, zoom, pitch, offset, curve: 1.7,
      duration: Math.round(810 + Math.min(360, distance * .85)),
      easing: t => .5 - .5 * Math.cos(Math.PI * t)}, open);
  }
  return {visit, cancel: () => cancel?.(), get flying() { return Boolean(cancel); }};
}
