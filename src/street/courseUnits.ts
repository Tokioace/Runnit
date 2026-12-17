export const km=(m:number)=>m<1000?Math.round(m)+' m':(m/1000).toFixed(2).replace('.',',')+' km'

// Round a single budget of metres, including on routes over one kilometre.
// The progress element, course matching and coach cues keep the raw values.
export function routeMetres(length: number, position: number) {
  const total = Math.round(length)
  const done = position >= length ? total : Math.min(total - 1, Math.max(0, Math.round(position)))
  return { total: total+' m', done: done+' m', left: (total-done)+' m' }
}
