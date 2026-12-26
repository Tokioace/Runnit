export const km=(m:number)=>m<1000?Math.round(m)+' m':(m/1000).toFixed(2).replace('.',',')+' km'

export function routeLiveHint(gps:boolean, turnPending:boolean, awake:boolean) {
  if (!gps) return 'Letzter Messstand · Warte auf GPS'
  if (turnPending) return 'Wende unklar · Zeit läuft weiter'
  return awake?'Display bleibt an · Blick auf die Strecke':'Display aktiv lassen · Nicht sperren'
}

// Round a single budget of metres, including on routes over one kilometre.
// The progress element, course matching and coach cues keep the raw values.
export function routeMetres(length: number, position: number) {
  const total = Math.round(length)
  const done = position >= length ? total : Math.min(total - 1, Math.max(0, Math.round(position)))
  return { total: total+' m', done: done+' m', left: (total-done)+' m' }
}

// The cyan diamond labels the ghost. The signed gap for coach cues, however,
// is positive when the runner is ahead. Keep both with the same accepted fix.
export function routeGhostComparison(distance:number, ghostM:number|undefined, marginM:number) {
  if (ghostM == null) return { gapM:null, ghostM:undefined, label:'im Ziel' }
  const gapM = distance - ghostM
  if (!Number.isFinite(gapM) || Math.abs(gapM) <= marginM)
    return { gapM:null, ghostM:undefined, label:'Abstand unklar' }
  return { gapM, ghostM, label:'ca. '+km(Math.abs(gapM))+(gapM>0?' hinter dir':' vor dir') }
}
