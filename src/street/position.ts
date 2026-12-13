import { withRequestDeadline } from '../lib/requestDeadline'

// The browser's own timeout excludes permission dialogs. Bound the caller's
// wait as well, so a missing callback cannot leave a button locked forever.
// Forward the original browser position, including its acquisition time.
export function readPosition(
  fix: PositionCallback, fail: (error?: GeolocationPositionError) => void,
  options: PositionOptions & {timeout:number}, signal?: AbortSignal,
) {
  void withRequestDeadline(
    () => new Promise<GeolocationPosition>((resolve,reject) =>
      navigator.geolocation.getCurrentPosition(resolve,reject,options)),
    options.timeout + 500, signal,
  ).then(position => {
    if (!signal?.aborted) fix(position)
  }, error => {
    if (!signal?.aborted) fail(error)
  })
}
