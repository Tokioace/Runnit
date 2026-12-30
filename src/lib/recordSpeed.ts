// Keep a uniform column width. Use hundredths only when they clarify a rounded tie.
export function recordSpeedPrecision(rows:readonly {value:number}[]):1|2 {
  const seen=new Map<string,string>()
  for(const {value} of rows){
    if(!Number.isFinite(value))continue
    const kmh=value*3.6
    const tenth=kmh.toFixed(1), hundredth=kmh.toFixed(2)
    const previous=seen.get(tenth)
    if(previous!==undefined && previous!==hundredth)return 2
    seen.set(tenth,hundredth)
  }
  return 1
}
