/** Bound the caller's wait even if a transport ignores abort.
 * A timed-out mutation can still have committed. Never infer rollback. */
export async function withRequestDeadline<T>(
  request: (signal: AbortSignal) => PromiseLike<T>,
  timeoutMs = 15000,
  parentSignal?: AbortSignal,
): Promise<T> {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647) {
    throw new Error('Invalid request deadline');
  }
  if (parentSignal?.aborted) throw new Error('Request aborted');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onParentAbort: (() => void) | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      onParentAbort = () => {
        reject(new Error('Request aborted'));
        controller.abort();
      };
      parentSignal?.addEventListener('abort', onParentAbort, { once: true });
      timer = setTimeout(() => {
        reject(new Error('Request deadline exceeded'));
        controller.abort();
      }, timeoutMs);
    });
    return await Promise.race([
      deadline,
      // Capture a synchronous transport throw without skipping registration of
      // the deadline promise, which may already have rejected during dispatch.
      new Promise<T>(resolve => resolve(request(controller.signal))),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (onParentAbort) parentSignal?.removeEventListener('abort', onParentAbort);
  }
}
