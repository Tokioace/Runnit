import type { RaceMotionSample } from './duelMotionEvidence.ts';
import { MAX_MOTION_GAP_MS } from './motionGap.ts';
import { isValidAccelerationMagnitude } from './motionMagnitude.ts';

/** Offline V8 reference front end. Not a step count or live race evidence. */
export const RHYTHM_SAMPLE_HZ = 60;
const FS = RHYTHM_SAMPLE_HZ;
export const RHYTHM_WINDOW_MS = 6000;
export const RHYTHM_MAX_SAMPLES = 1200;
const NFFT = 4096;
const MIN_BOUT = 150;
const RMS_SIZE = 30;
const MIN_RMS = 2.5;
const MERGE_GAP = 30;
const MIN_BIN = Math.ceil(0.8 * NFFT / FS);
const MAX_BIN = Math.floor(4.8 * NFFT / FS);
const HZ = FS / NFFT;
type Vector = number[];
/** RMS island center intervals are movement evidence, not footfall periods. */
export type RhythmRecurrenceEvidence = Readonly<{
  islandCount: number;
  minCenterIntervalMs: number;
  maxCenterIntervalMs: number;
  meanCenterIntervalMs: number;
}>;
export type RhythmBout = Readonly<{
  startMs: number;
  endMs: number;
  baseHz: number;
  frequencyHz: number;
  harmonicSelected: boolean;
  channel: number;
  concentration: number;
  signal: readonly number[];
  recurrence?: RhythmRecurrenceEvidence;
}>;

/** Evaluation-local activity evidence; overlapping windows are not unique bouts.
 * endMs is the last observed grid point, not an extrapolated exclusive end.
 * Grid durations and quiet gaps use sample counts at RHYTHM_SAMPLE_HZ. */
export type RhythmActivityDecision = Readonly<{
  reason: 'short-segment' | 'inactive' | 'short-bout' | 'spectral-rejection' | 'accepted';
  startMs: number;
  endMs: number;
  gridSamples: number;
  activeSamples: number;
  maxMergedGapSamples: number;
  precedingGapSamples: number | null;
  adaptive?: true;
  recurrence?: RhythmRecurrenceEvidence;
}>;
export type RhythmActivityObserver = (decision: RhythmActivityDecision) => void;
export type RhythmActivityMode = 'v8' | 'adaptive-activity-v1' | 'adaptive-transition-v1';

// Symmetric 3x3 covariance eigenbasis via deterministic Jacobi rotations.
function canonicalMotion(rows: Vector[]): Vector[] {
  const n = rows.length;
  const means = [0, 0, 0, 0];
  for (const q of rows) for (let j = 0; j < 4; j++) means[j] += q[j] / n;
  const centered = rows.map(q => q.slice(0, 3).map((v, j) => v - means[j]));
  const c = Array.from({length: 3}, () => [0, 0, 0]);
  const v = [[1,0,0],[0,1,0],[0,0,1]];
  for (const x of centered) for (let i=0;i<3;i++) for(let j=i;j<3;j++) c[i][j] += x[i]*x[j];
  for (let i=0;i<3;i++) for(let j=0;j<i;j++) c[i][j]=c[j][i];
  for(let iter=0;iter<48;iter++){
    let p=0,q=1;
    for(const [i,j] of [[0,2],[1,2]]) if(Math.abs(c[i][j])>Math.abs(c[p][q])){p=i;q=j;}
    if(Math.abs(c[p][q])<=1e-14*Math.max(1,Math.abs(c[0][0]),Math.abs(c[1][1]),Math.abs(c[2][2]))) break;
    const theta=0.5*Math.atan2(2*c[p][q],c[q][q]-c[p][p]);
    const co=Math.cos(theta),si=Math.sin(theta);
    const pp=c[p][p],qq=c[q][q],pq=c[p][q];
    for(let k=0;k<3;k++){
      if(k!==p&&k!==q){
        const kp=c[k][p],kq=c[k][q];
        c[k][p]=c[p][k]=co*kp-si*kq;
        c[k][q]=c[q][k]=si*kp+co*kq;
      }
      const vp=v[k][p],vq=v[k][q];
      v[k][p]=co*vp-si*vq;v[k][q]=si*vp+co*vq;
    }
    c[p][p]=co*co*pp-2*si*co*pq+si*si*qq;
    c[q][q]=si*si*pp+2*si*co*pq+co*co*qq;
    c[p][q]=c[q][p]=0;
  }
  const order=[0,1,2].sort((a,b)=>c[b][b]-c[a][a]);
  const values=order.map(i=>c[i][i]);
  const scale=Math.max(values[0],1e-12);
  const projected=centered.map(x=>order.map(j=>x[0]*v[0][j]+x[1]*v[1][j]+x[2]*v[2][j]));
  const mag=rows.map(x=>x[3]-means[3]);
  const magNorm=Math.sqrt(mag.reduce((sum,x)=>sum+x*x,0));
  const channels=rows.map(x=>[0,0,0,x[3]]);
  for(let i=0;i<3;){
    let j=i+1;
    while(j<3&&Math.abs(values[j]-values[i])<=1e-6*scale)j++;
    if(values[i]>1e-8*scale){
      if(j-i>1){
        // Near-degenerate eigenspaces have no unique axes. Use invariant norm.
        for(let k=0;k<n;k++)channels[k][i]=Math.hypot(...projected[k].slice(i,j));
      }else{
        const col=projected.map(x=>x[i]);
        const corr=col.reduce((sum,x,k)=>sum+x*mag[k],0);
        const norm=Math.sqrt(col.reduce((sum,x)=>sum+x*x,0))*magNorm;
        const max=Math.max(...col.map(Math.abs));
        const anchor=col.find(x=>Math.abs(x)>0.25*max);
        const sign=Math.abs(corr)>0.05*norm&&norm>0?(corr>0?1:-1):(anchor===undefined||anchor>0?1:-1);
        for(let k=0;k<n;k++)channels[k][i]=col[k]*sign;
      }
    }
    i=j;
  }
  return channels;
}

// Real-input Hann periodogram, SciPy's constant detrend and one-sided density.
// Radix-2 FFT instead of a separate full DFT for every frequency/channel.
function normalizedSpectrum(values: Vector): Float64Array {
  const re=new Float64Array(NFFT),im=new Float64Array(NFFT);
  const n=values.length,mean=values.reduce((a,b)=>a+b,0)/n;
  let windowPower=0;
  for(let i=0;i<n;i++){
    const w=0.5-0.5*Math.cos(2*Math.PI*i/n);
    re[i]=(values[i]-mean)*w;
    windowPower+=w*w;
  }
  for(let i=1,j=0;i<NFFT;i++){
    let bit=NFFT>>1;
    while(j&bit){j^=bit;bit>>=1;}
    j^=bit;
    if(i<j){const x=re[i];re[i]=re[j];re[j]=x;}
  }
  for(let len=2;len<=NFFT;len*=2){
    const half=len/2;
    for(let k=0;k<half;k++){
      const angle=-2*Math.PI*k/len,co=Math.cos(angle),si=Math.sin(angle);
      for(let i=k;i<NFFT;i+=len){
        const j=i+half,tr=co*re[j]-si*im[j],ti=si*re[j]+co*im[j];
        re[j]=re[i]-tr;im[j]=im[i]-ti;re[i]+=tr;im[i]+=ti;
      }
    }
  }
  const power=new Float64Array(NFFT/2+1);
  let total=0;
  for(let k=0;k<power.length;k++){
    power[k]=(re[k]*re[k]+im[k]*im[k])*(k===0||k===NFFT/2?1:2)/(FS*windowPower);
    total+=power[k];
  }
  const scale=Math.max(total,1e-12);
  for(let k=0;k<power.length;k++)power[k]/=scale;
  return power;
}

function selectSpectrum(rows: Vector[], startMs: number): RhythmBout | null {
  const q=canonicalMotion(rows);
  const p=[0,1,2,3].map(j=>normalizedSpectrum(q.map(x=>x[j])));
  const pooled=p[0].map((x,k)=>(x+p[1][k]+p[2][k]+p[3][k])/4);
  let k=MIN_BIN;
  for(let j=k+1;j<=MAX_BIN;j++)if(pooled[j]>pooled[k])k=j;
  const baseHz=k*HZ;
  let harmonicSelected=false;
  if(Math.round(2*baseHz/HZ)*HZ<=4.8){
    const width=Math.max(0.1,2/(rows.length/FS));
    let best=-1;
    for(let j=MIN_BIN;j<=MAX_BIN;j++)if(Math.abs(j*HZ-2*baseHz)<=width&&(best<0||pooled[j]>pooled[best]))best=j;
    if(best>=0&&pooled[best]>=0.6*pooled[k]&&p[3][best]>p[3][k]){
      k=best;harmonicSelected=true;
    }
  }
  const frequencyHz=k*HZ;
  const width=Math.max(0.2,FS/rows.length);
  let concentration=0;
  for(let j=0;j<pooled.length;j++)if(Math.abs(j*HZ-frequencyHz)<=width)concentration+=pooled[j];
  if(concentration<0.10)return null;
  const max=Math.max(...p.map(x=>x[k]));
  let channel=3;
  while(channel>0&&p[channel][k]<max-1e-10)channel--;
  return {startMs,endMs:startMs+(rows.length-1)*1000/FS,baseHz,frequencyHz,harmonicSelected,channel,concentration,signal:q.map(x=>x[channel])};
}

// Match uniform_filter1d(..., size=30, mode='reflect', origin=0).
function reflect(i: number,n: number): number {
  while(i<0||i>=n)i=i<0?-i-1:2*n-i-1;
  return i;
}

/** Experimental local recurrence gate; never replace a duration-eligible V8
 * group. All constants are research bounds, not calibrated gait thresholds.
 * Each eligible chain has >=3 observed RMS islands and locally compatible
 * center intervals. The existing spectrum/peak checks still apply exactly once.
 * Quiet samples remain measured samples; no interpolation across capture gaps.
 * A quiet interval is not proof of walking, nor of a true physical stop. */
function recoverShortActivityGroups(groups: Vector[], islands: Vector[]): Vector[] {
  const recovered: Vector[]=[];
  let k=0,rawIndex=0;
  while(k<groups.length){
    if(groups[k][1]-groups[k][0]>=MIN_BOUT){k++;continue;}
    const first=k;
    while(k<groups.length&&groups[k][1]-groups[k][0]<MIN_BOUT)k++;
    const lo=groups[first][0],hi=groups[k-1][1];
    let chain: Vector[]=[];
    let lastPeriod: number | null=null;
    const emit=()=>{
      if(chain.length<3)return;
      const start=chain[0][0],end=chain[chain.length-1][1];
      if(end-start<MIN_BOUT)return;
      let active=0,maxGap=0,minPeriod=Infinity,maxPeriod=0,totalPeriod=0;
      for(let j=0;j<chain.length;j++){
        active+=chain[j][1]-chain[j][0];
        if(j>0){
          maxGap=Math.max(maxGap,chain[j][0]-chain[j-1][1]);
          const period=(chain[j][0]+chain[j][1]-chain[j-1][0]-chain[j-1][1])/2;
          minPeriod=Math.min(minPeriod,period);
          maxPeriod=Math.max(maxPeriod,period);
          totalPeriod+=period;
        }
      }
      recovered.push([start,end,active,maxGap,1,chain.length,minPeriod,maxPeriod,totalPeriod/(chain.length-1)]);
    };
    while(rawIndex<islands.length&&islands[rawIndex][0]<lo)rawIndex++;
    while(rawIndex<islands.length&&islands[rawIndex][1]<=hi){
      const x=islands[rawIndex++];
      if(x[1]-x[0]<6)continue; // Ignore <100 ms RMS islands, not raw samples.
      if(chain.length){
        const previous=chain[chain.length-1];
        const period=(x[0]+x[1]-previous[0]-previous[1])/2;
        const gap=x[0]-previous[1];
        // Interval limits are deliberately distinct from the V8 spectral band.
        // Relative tolerance permits tempo drift without a global cadence lock.
        if(period<39||period>102||gap>75||
          (lastPeriod!==null&&Math.max(period,lastPeriod)>1.7*Math.min(period,lastPeriod))){
          emit();chain=[];lastPeriod=null;
        }else lastPeriod=period;
      }
      chain.push(x);
    }
    emit();
  }
  if(recovered.length===0)return groups;
  // Only short groups are replaced. No overlapping spectra or double count.
  return [...groups.filter(g=>g[1]-g[0]>=MIN_BOUT||
    !recovered.some(r=>r[0]<g[1]&&g[0]<r[1])),...recovered].sort((a,b)=>a[0]-b[0]);
}

function analyzeSegment(samples: readonly RaceMotionSample[], onActivity?: RhythmActivityObserver,
  mode: RhythmActivityMode='v8'): RhythmBout[] {
  const origin=samples[0].timestampMs;
  const duration=samples[samples.length-1].timestampMs-origin;
  if(duration<2500){
    onActivity?.({reason:'short-segment',startMs:origin,endMs:origin+duration,
      gridSamples:0,activeSamples:0,maxMergedGapSamples:0,precedingGapSamples:null});
    return [];
  }
  const count=Math.ceil(duration*FS/1000);
  const rows: Vector[]=[];
  let j=0;
  for(let i=0;i<count;i++){
    const t=i*1000/FS;
    while(j+1<samples.length-1&&samples[j+1].timestampMs-origin<t)j++;
    const a=samples[j],b=samples[j+1];
    const f=(t-(a.timestampMs-origin))/(b.timestampMs-a.timestampMs);
    const x=[a.ax,a.ay,a.az,a.accelerationMagnitudeMps2],y=[b.ax,b.ay,b.az,b.accelerationMagnitudeMps2];
    rows.push(x.map((v,k)=>v+f*(y[k]-v)));
  }
  const squared=rows.map(x=>x[3]*x[3]);
  const groups: Vector[]=[];
  const islands=mode!=='v8'?[] as Vector[]:null;
  let begin=-1;
  // Bounded 360-grid-sample window; centered RMS uses only observed segment.
  for(let i=0;i<=rows.length;i++){
    let active=false;
    if(i<rows.length){
      let sum=0;
      for(let j=i-RMS_SIZE/2;j<i+RMS_SIZE/2;j++)sum+=squared[reflect(j,rows.length)];
      active=sum/RMS_SIZE>MIN_RMS*MIN_RMS;
    }
    if(active&&begin<0)begin=i;
    if(!active&&begin>=0){
      islands?.push([begin,i]);
      const last=groups[groups.length-1];
      if(last&&begin-last[1]<MERGE_GAP){
        if(onActivity){
          last[2]+=i-begin;
          last[3]=Math.max(last[3],begin-last[1]);
        }
        last[1]=i;
      }else groups.push(onActivity?[begin,i,i-begin,0]:[begin,i]);
      begin=-1;
    }
  }
  const result: RhythmBout[]=[];
  if(groups.length===0)onActivity?.({reason:'inactive',startMs:origin,
    endMs:origin+(rows.length-1)*1000/FS,gridSamples:rows.length,
    activeSamples:0,maxMergedGapSamples:0,precedingGapSamples:null});
  let previousEnd: number | null=null;
  for(const [lo,hi,activeSamples,maxMergedGapSamples,adaptive,islandCount,minPeriod,maxPeriod,meanPeriod] of islands?recoverShortActivityGroups(groups,islands):groups){
    const recurrence=adaptive===1?{islandCount,minCenterIntervalMs:minPeriod*1000/FS,
      maxCenterIntervalMs:maxPeriod*1000/FS,meanCenterIntervalMs:meanPeriod*1000/FS}:undefined;
    const longEnough=hi-lo>=MIN_BOUT;
    const bout=longEnough?selectSpectrum(rows.slice(lo,hi),origin+lo*1000/FS):null;
    if(onActivity){
      onActivity({reason:!longEnough?'short-bout':bout?'accepted':'spectral-rejection',
        startMs:origin+lo*1000/FS,endMs:origin+(hi-1)*1000/FS,
        gridSamples:hi-lo,activeSamples,maxMergedGapSamples,
        precedingGapSamples:previousEnd===null?null:lo-previousEnd,
        ...(recurrence?{adaptive:true as const,recurrence}:{})});
      previousEnd=hi;
    }
    if(bout)result.push(recurrence?{...bout,recurrence}:bout);
  }
  return result;
}

/** Shared validity contract for window and chronological replay input. */
export function isValidRhythmSample(s: RaceMotionSample): boolean {
  return Number.isFinite(s.timestampMs)&&s.timestampMs>=0&&
    [s.ax,s.ay,s.az].every(Number.isFinite)&&
    isValidAccelerationMagnitude(Math.hypot(s.ax,s.ay,s.az))&&
    isValidAccelerationMagnitude(s.accelerationMagnitudeMps2);
}

/** Strict bounded input: no interpolation across capture gaps, no mutation,
 * no extrapolation past the last observed sample. Missing axes fail closed.
 * Selected signal is local-only input for the subsequent V8 filter port. */
export function analyzeRhythmWindow(samples: readonly RaceMotionSample[], onActivity?: RhythmActivityObserver,
  mode: RhythmActivityMode='v8'): RhythmBout[] {
  if(samples.length>RHYTHM_MAX_SAMPLES)throw new RangeError('Rhythm sample capacity exceeded');
  if(samples.length===0)return [];
  const start=samples[0].timestampMs;
  let previous=-Infinity;
  for(const s of samples){
    if(!isValidRhythmSample(s)||s.timestampMs<=previous)throw new RangeError('Invalid rhythm sample');
    previous=s.timestampMs;
  }
  if(previous-start>RHYTHM_WINDOW_MS)throw new RangeError('Rhythm window capacity exceeded');
  const result: RhythmBout[]=[];
  let lo=0;
  for(let i=1;i<=samples.length;i++){
    if(i===samples.length||samples[i].timestampMs-samples[i-1].timestampMs>MAX_MOTION_GAP_MS){
      if(i-lo>=2)result.push(...analyzeSegment(samples.slice(lo,i),onActivity,mode));
      lo=i;
    }
  }
  return result;
}
