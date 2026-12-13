/** Uniform integer in [0, count) for local styling and demo choices.
 * Use equal-sized buckets and discard the incomplete tail of the uint32 range. */
export function randomIndex(count: number): number {
  const range = 2 ** 32;
  if (!Number.isInteger(count) || count < 1 || count > range) throw new RangeError('Invalid choice count');
  const bucket = Math.floor(range / count);
  const sample = new Uint32Array(1);
  do {
    crypto.getRandomValues(sample);
  } while (sample[0] >= bucket * count);
  return Math.floor(sample[0] / bucket);
}
