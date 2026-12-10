import { analyzeRhythmWindow, RHYTHM_SAMPLE_HZ, type RhythmBout, type RhythmActivityObserver, type RhythmActivityMode, type RhythmRecurrenceEvidence } from './rhythmWindow.ts';
import type { RaceMotionSample } from './duelMotionEvidence.ts';

/** V8 research detector. No official step, speed, distance or FairPlay claim.
 * Forward/backward filtering is only causal when confirmation is delayed. */
const FS = RHYTHM_SAMPLE_HZ;
const PAD = 21;
type Section = readonly [number, number, number, number, number];
type Pole = { re: number; im: number };

function bandpass(hz: number): Section[] {
  // Third-order analog Butterworth prototype, lowpass -> bandpass, bilinear
  // transform with prewarping. All three digital pole pairs are complex.
  const bilinear = 2 * FS;
  const lo = bilinear * Math.tan(Math.PI * Math.max(0.35, hz * 0.7) / FS);
  const hi = bilinear * Math.tan(Math.PI * Math.min(8, hz * 1.3) / FS);
  const bw = hi - lo, center2 = lo * hi;
  const tr = -bw / 2, ti = bw * Math.sqrt(3) / 2;
  const dr = tr * tr - ti * ti - 4 * center2, di = 2 * tr * ti;
  const abs = Math.hypot(dr, di);
  const sr = Math.sqrt((abs + dr) / 2), si = -Math.sqrt((abs - dr) / 2);
  const analog: Pole[] = [
    { re: -bw / 2, im: Math.sqrt(4 * center2 - bw * bw) / 2 },
    { re: (tr + sr) / 2, im: (ti + si) / 2 },
    { re: (tr - sr) / 2, im: (ti - si) / 2 },
  ];
  let denom = 1;
  const digital = analog.map(p => {
    const d = (bilinear - p.re) ** 2 + p.im ** 2;
    denom *= d;
    const re = (bilinear ** 2 - p.re ** 2 - p.im ** 2) / d;
    const im = 2 * bilinear * p.im / d;
    return { re, radius2: re * re + im * im };
  }).sort((a,b) => a.radius2 - b.radius2);
  const gain = bw ** 3 * bilinear ** 3 / denom;
  // Within the V8 search band SciPy's nearest SOS pairing orders the
  // zeros (-1,-1), (-1,+1), (+1,+1) by increasing pole radius.
  return digital.map((p,i): Section => {
    const scale = i === 0 ? gain : 1;
    return [scale, scale * (i === 0 ? 2 : i === 1 ? 0 : -2),
      scale * (i === 1 ? -1 : 1), -2 * p.re, p.radius2];
  });
}

/** Transposed direct-form II with each section initialized at steady state,
 * equivalent to sosfilt_zi scaled by the first value of the cascade. */
function filterPass(input: number[], sections: Section[]): number[] {
  let values = input;
  for (const [b0,b1,b2,a1,a2] of sections) {
    const first = values[0];
    const steady = (b0 + b1 + b2) / (1 + a1 + a2) * first;
    let z1 = steady - b0 * first, z2 = b2 * first - a2 * steady;
    values = values.map(x => {
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      return y;
    });
  }
  return values;
}

/** SciPy sosfiltfilt default odd padding (21 for this three-SOS filter).
 * Reject insufficient or nonfinite evidence rather than fabricate endpoints. */
export function filterRhythmSignal(signal: readonly number[], hz: number): number[] {
  if (!Number.isFinite(hz) || hz < 0.8 || hz > 4.8 ||
      signal.length <= PAD || signal.length > 360 ||
      !signal.every(Number.isFinite)) throw new RangeError('Invalid rhythm filter input');
  const first = signal[0], last = signal[signal.length - 1];
  const padded = [
    ...Array.from({ length: PAD }, (_,i) => 2 * first - signal[PAD - i]),
    ...signal,
    ...Array.from({ length: PAD }, (_,i) => 2 * last - signal[signal.length - 2 - i]),
  ];
  const sos = bandpass(hz);
  const forward = filterPass(padded,sos);
  const output = filterPass(forward.reverse(),sos).reverse().slice(PAD,-PAD);
  if (!output.every(Number.isFinite)) throw new RangeError('Nonfinite rhythm filter output');
  return output;
}

export type RhythmPeakRejection = Readonly<{
  index: number;
  reason: 'distance' | 'prominence';
  prominence: number | null;
  minimumProminence: number;
}>;
export type RhythmPeakRejectionObserver = (rejection: RhythmPeakRejection) => void;

/** Local maxima (plateau midpoint rounded down), distance selection by height
 * before prominence. Exact height ties prefer the later peak deterministically;
 * NumPy's unstable tie sort is not a guaranteed cross-platform contract. */
export function selectRhythmPeakIndices(values: readonly number[], hz: number,
  onRejected?: RhythmPeakRejectionObserver): number[] {
  if (!Number.isFinite(hz) || hz < 0.8 || hz > 4.8 ||
      values.length > 360 || !values.every(Number.isFinite)) throw new RangeError('Invalid rhythm peaks input');
  if (values.length < 3) return [];
  const n = values.length;
  const mean = values.reduce((a,b) => a + b,0) / n;
  const minimum = 0.5 * Math.sqrt(values.reduce((sum,x) => sum + (x-mean)**2,0) / n);
  const distance = Math.max(1,Math.floor(FS / hz * 0.65));
  const maxima: number[] = [];
  for (let i=1;i<n-1;i++) {
    if (values[i-1] >= values[i]) continue;
    let end=i;
    while(end+1<n && values[end+1] === values[i]) end++;
    if(end+1<n && values[end+1]<values[i]) maxima.push(Math.floor((i+end)/2));
    i=end;
  }
  const retained: number[] = [];
  for(const p of [...maxima].sort((a,b)=>values[b]-values[a]||b-a)) {
    if(retained.every(q=>Math.abs(p-q)>=distance)) retained.push(p);
    else onRejected?.({index:p,reason:'distance',prominence:null,minimumProminence:minimum});
  }
  return retained.sort((a,b)=>a-b).filter(p=>{
    const height=values[p];
    let left=height,right=height;
    // Equal-height maxima do not stop the search; a higher peak does.
    for(let i=p-1;i>=0 && values[i]<=height;i--) left=Math.min(left,values[i]);
    for(let i=p+1;i<n && values[i]<=height;i++) right=Math.min(right,values[i]);
    const prominence=height-Math.max(left,right);
    if(prominence>=minimum)return true;
    onRejected?.({index:p,reason:'prominence',prominence,minimumProminence:minimum});
    return false;
  });
}

export type RhythmPeakBout = Omit<RhythmBout,'signal'> & Readonly<{
  candidateTimesMs: readonly number[];
}>;

export type RhythmWaveRejection = Readonly<{
  offsetMs: number;
  boutStartMs: number;
  boutEndMs: number;
  frequencyHz: number;
  reason: RhythmPeakRejection['reason'];
  prominence: number | null;
  minimumProminence: number;
  recurrence?: RhythmRecurrenceEvidence;
}>;
export type RhythmWaveObserver = (rejection: RhythmWaveRejection) => void;

/** One implementation for every mode. Past-window result only; the delayed
 * stream will establish confirmation ownership and GO/finish boundaries.
 * Optional audit observes the actual decision, never reruns the filter. */
export function analyzeRhythmPeaks(samples: readonly RaceMotionSample[],
  onRejected?: RhythmWaveObserver, onActivity?: RhythmActivityObserver,
  mode: RhythmActivityMode='v8'): RhythmPeakBout[] {
  return analyzeRhythmWindow(samples,onActivity,mode).map(({signal,...bout})=>{
    const filtered=filterRhythmSignal(signal,bout.frequencyHz);
    const indices=selectRhythmPeakIndices(filtered,bout.frequencyHz,onRejected?r=>onRejected({
      offsetMs:bout.startMs+r.index*1000/FS,boutStartMs:bout.startMs,boutEndMs:bout.endMs,
      frequencyHz:bout.frequencyHz,reason:r.reason,prominence:r.prominence,
      minimumProminence:r.minimumProminence,
      ...(bout.recurrence?{recurrence:bout.recurrence}:{}),
    }):undefined);
    return {...bout,candidateTimesMs:indices.map(i=>bout.startMs+i*1000/FS)};
  });
}
