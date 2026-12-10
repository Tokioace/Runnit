// Opt-in local synthetic report; no private traces or official gait metrics.
import {pathToFileURL} from 'node:url';
import {replayRhythmPrefix} from '../src/lib/rhythmStream.ts';
import {profiles,pulses,additionalProfiles,controlSamples,controlNames} from './rhythm-synthetic-profiles.mjs';
const MODES=['v8','adaptive-activity-v1','adaptive-transition-v1'];
const TOLERANCE_MS=200;
/** The fixture centers are separated by >=400 ms; strict <200 ms means
 * no event is eligible for two reference centers. Count duplicates as
 * unmatched candidates, not additional successful reference matches. */
export function scoreSyntheticPulses(events,centers){
 if(centers.some((c,i)=>!Number.isFinite(c)||(i>0&&c-centers[i-1]<2*TOLERANCE_MS)))
  throw new RangeError('Synthetic centers must be finite and separated');
 const matched=new Set();
 let unmatchedCandidates=0;
 for(const e of events){
  const i=centers.findIndex(c=>Math.abs(e.offsetMs-c)<TOLERANCE_MS);
  if(i<0||matched.has(i))unmatchedCandidates++;else matched.add(i);
 }
 return {referenceImpulses:centers.length,candidates:events.length,matchedImpulses:matched.size,
  unmatchedCandidates,missingImpulses:centers.filter((_,i)=>!matched.has(i))};
}
function run(samples,centers){
 return Object.fromEntries(MODES.map(mode=>{
  const result=replayRhythmPrefix(samples,0,samples.at(-1).timestampMs,undefined,undefined,mode);
  return [mode,scoreSyntheticPulses(result.candidateEvents,centers)];
 }));
}
export function evaluateSyntheticRhythm(){
 const names=['steady-slow','accelerate','brake','switch','pause-restart'];
 return {diagnosticOnly:true,reference:'synthetic-impulse-centers-not-footfalls',toleranceMs:TOLERANCE_MS,
  development:profiles.map((centers,i)=>({name:names[i],results:run(pulses(centers),centers)})),
  additional:additionalProfiles.map(({name,centers})=>({name,results:run(pulses(centers),centers)})),
  negativeControls:controlNames.map(name=>({name,results:run(controlSamples(name),[])}))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 console.log(JSON.stringify(evaluateSyntheticRhythm(),null,2));
}
