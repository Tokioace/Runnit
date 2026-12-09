// Both flags must be explicitly approved on the target backend.
// No probe or network request is performed to determine availability.
export function completeStatisticsEnabled(complete: unknown, pairedBatch: unknown): boolean {
  return complete === 'true' && pairedBatch === 'true';
}
