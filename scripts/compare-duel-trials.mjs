// Offline only. Pair slots, never users. A matching slot label cannot
// establish a shared start, two distinct devices or independent timing.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { summarizeFieldTrials } from './summarize-gps-field-trials.mjs';

function series() {
  return {sameOrder:0, reversed:0, bothTied:0, deviceTieOnly:0, referenceTieOnly:0, errors:[]};
}

function compare(group, a, b) {
  // Published duel durations are stored in whole milliseconds. Preserve
  // the timing reference's resolution when distinguishing a tie.
  const measured = Math.round(a.report.durationSeconds * 1000) - Math.round(b.report.durationSeconds * 1000);
  const reference = (a.referenceSeconds - b.referenceSeconds) * 1000;
  if (!measured) {
    if (!reference) group.bothTied++;
    else group.deviceTieOnly++;
  } else if (!reference) group.referenceTieOnly++;
  else if (Math.sign(measured) === Math.sign(reference)) group.sameOrder++;
  else group.reversed++;
  group.errors.push(Math.abs(measured - reference));
}

function aggregate({errors, ...counts}) {
  const size = errors.length;
  const round = n => Math.round(n * 1000) / 1000;
  return {compared:size,...counts,
    meanAbsoluteGapErrorMs:size ? round(errors.reduce((sum,n)=>sum+n,0)/size) : null,
    maxAbsoluteGapErrorMs:size ? round(Math.max(...errors)) : null};
}

export function compareDuelTrials(first, second) {
  // Reuse the complete diagnostic, privacy and attempt checks on both
  // manifests before considering exclusions or any result.
  const left = summarizeFieldTrials(first,'duel');
  const right = summarizeFieldTrials(second,'duel');
  if (left.distanceSet !== right.distanceSet || first.length !== second.length)
    throw Error('Incompatible plans');
  // The diagnostics deliberately carry no permanent runner identifier.
  // Flag all uses of an indistinguishable export, including copied rows
  // on the same phone or in a different slot on the other phone.
  const reports = [...first,...second].filter(row=>row.report);
  const repeated = new Set(reports.filter((row,i)=>reports.some((other,j)=>
    i!==j && isDeepStrictEqual(row.report,other.report))));
  const bySlot = new Map(second.map(row=>[row.id,row]));
  const distances = left.distances.map(({distance,planned})=>{
    const counts = {notRun:0,oneSideOnly:0,incompleteReports:0,identicalReports:0,missingReference:0};
    const continuous = series(), interrupted = series();
    const affected = report => report.gpsObservationGapCount || report.recoveryEpisodes;
    for (const a of first) {
      if (a.distanceMeters !== distance) continue;
      const b = bySlot.get(a.id);
      if (!b || b.distanceMeters !== distance) throw Error('Incompatible slots');
      if (a.outcome === 'not-run' && b.outcome === 'not-run') counts.notRun++;
      else if (a.outcome === 'not-run' || b.outcome === 'not-run') counts.oneSideOnly++;
      else if (!a.report || !b.report) counts.incompleteReports++;
      // A repeated export cannot substantiate a second lane. Keep this
      // visible as ambiguous, even if a genuine tie is possible.
      else if (repeated.has(a) || repeated.has(b)) counts.identicalReports++;
      else if (a.referenceSeconds === null || b.referenceSeconds === null) counts.missingReference++;
      else compare(affected(a.report)||affected(b.report)?interrupted:continuous,a,b);
    }
    return {distance,planned,...counts,continuous:aggregate(continuous),gapOrRecovery:aggregate(interrupted)};
  });
  return {scope:'experimental-duel-pairs-only',acceptance:'not-assessed',distanceSet:left.distanceSet,distances};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 4) throw Error();
    const load = path => JSON.parse(readFileSync(path,'utf8'));
    console.log(JSON.stringify(compareDuelTrials(load(process.argv[2]),load(process.argv[3])),null,2));
  } catch {
    console.error('Expected two valid, matching local duel plans.');
    process.exitCode = 1;
  }
}
