/** Build-time compatibility for the verified pre-upgrade account schema.
 * This only changes admission and storage. Saved runs keep their distance. */
declare const __RUNNIT_LEGACY_951__: boolean;
export function legacySprint60(distance: number): boolean {
  return typeof __RUNNIT_LEGACY_951__ !== 'undefined' && __RUNNIT_LEGACY_951__ && distance === 60;
}
