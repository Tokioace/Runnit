import { withRequestDeadline } from '../lib/requestDeadline'

// The browser's own timeout excludes permission dialogs. Bound the caller's
// wait as well, so a missing callback cannot leave a button locked forever.
// Forward the original browser position, including its acquisition time.
export function readPosition(
  fix: PositionCallback, fail: (error?: GeolocationPositionError) => void,
  options: PositionOptions & {timeout:number}, signal?: AbortSignal,
  onLateDenial?: (error: GeolocationPositionError) => void,
) {
  void withRequestDeadline(
    deadline => new Promise<GeolocationPosition>((resolve,reject) =>
      navigator.geolocation.getCurrentPosition(resolve, error => {
        // A permission dialog can outlive our UI deadline. Its refusal
        // still affects an active watch, never the next request or run.
        if (deadline.aborted && !signal?.aborted && error?.code === 1) onLateDenial?.(error)
        reject(error)
      },options)),
    options.timeout + 500, signal,
  ).then(position => {
    if (!signal?.aborted) fix(position)
  }, error => {
    if (!signal?.aborted) fail(error)
  })
}
