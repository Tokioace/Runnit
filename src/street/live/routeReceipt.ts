// Display recovery only. No raw locations, repeated submission or client-side
// award. The server has already validated the run against its start ticket.
type Expected = {ticket:string; owner:string; route:string; distance:number; ms:number}

export function matchesRouteReceipt(row:unknown, expected:Expected): boolean {
  if (!row || typeof row !== 'object') return false
  const run=row as Record<string,unknown>
  return !!expected.ticket && !!expected.owner && !!expected.route &&
    Number.isSafeInteger(expected.ms) && expected.ms>0 && Number.isFinite(expected.distance) && expected.distance>0 &&
    run.id===expected.ticket && run.user_id===expected.owner && run.mode==='route' &&
    run.route_id===expected.route && run.distance===expected.distance && run.ms===expected.ms &&
    !!run.review && typeof run.review==='object' && 'complete' in run.review && run.review.complete===true
}
