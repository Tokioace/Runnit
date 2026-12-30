import type { createPhotonGeocoder, RegionHit } from './rankingGeocoder.ts';
import { withRequestDeadline } from './requestDeadline.ts';

const fixTimeoutMs = 10_000;
const lookupTimeoutMs = 15_000;

/** Call only from the user's location action. No watcher or permission probe. */
export async function locateArea(
  geocoder: Pick<ReturnType<typeof createPhotonGeocoder>, 'locate'>,
  signal: AbortSignal,
): Promise<RegionHit | null> {
  const deadline = Date.now() + lookupTimeoutMs;
  const hit = await withRequestDeadline(async request => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      throw new Error('Standort nicht verfügbar.');
    }
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('Standort nicht verfügbar.')), {
        enableHighAccuracy: false, maximumAge: 0, timeout: fixTimeoutMs,
      });
    });
    // getCurrentPosition cannot be cancelled. A permission dialog can also
    // defer timers, so check the deadline before contacting the geocoder.
    if (request.aborted) throw new Error('Request aborted');
    const now = Date.now();
    const { timestamp, coords: { latitude, longitude } } = position;
    if (now >= deadline || !Number.isFinite(timestamp) || timestamp <= 0 ||
        timestamp > now || now - timestamp > fixTimeoutMs ||
        !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
        !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      throw new Error('Kein aktueller Standort verfügbar.');
    }
    // Pass only approximate coordinates across the provider boundary.
    return geocoder.locate(Number(latitude.toFixed(3)), Number(longitude.toFixed(3)), request);
  }, lookupTimeoutMs, signal);
  if (signal.aborted) throw new Error('Request aborted');
  if (Date.now() >= deadline) throw new Error('Request deadline exceeded');
  return hit;
}
