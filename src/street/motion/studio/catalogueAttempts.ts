// One instance per visible set of Creator thumbnails. The caller supplies
// uncached indices in selection order, so hidden items never enter the queue.
export function createCatalogueAttempts() {
  const failures = new Map<number, number>();
  let consecutive = 0;
  return {
    next(indices: readonly number[]) {
      if (consecutive >= 3) return undefined;
      // Try the closest tile twice, then let its neighbours render before
      // one last attempt. A broken thumbnail cannot starve the whole strip.
      return indices.find(i => (failures.get(i) ?? 0) < 2)
        ?? (consecutive === 0 ? indices.find(i => failures.get(i) === 2) : undefined);
    },
    complete(index: number, success: boolean) {
      if (success) {
        failures.delete(index);
        consecutive = 0;
      } else {
        failures.set(index, (failures.get(index) ?? 0) + 1);
        consecutive++;
      }
    }
  };
}
