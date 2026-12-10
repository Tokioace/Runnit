// Private diagnostic features from existing native-arm observations. Not gait labels.
const unavailable=reason=>({diagnosticOnly:true,timeOrigin:'native_arm',status:'unavailable',reason});
const finite=Number.isFinite;
const norm=v=>Math.hypot(...v);
function bucket(){return {samples:0,accelerationSquared:0,verticalSquared:0,horizontalSquared:0,rotationSquared:0};}
function summarize(b){return {samples:b.samples,accelerationRmsMps2:b.samples?Math.sqrt(b.accelerationSquared/b.samples):null,
  verticalRmsMps2:b.samples?Math.sqrt(b.verticalSquared/b.samples):null,
  horizontalRmsMps2:b.samples?Math.sqrt(b.horizontalSquared/b.samples):null,
  rotationRmsRadS:b.samples?Math.sqrt(b.rotationSquared/b.samples):null,
  verticalEnergyFraction:b.accelerationSquared>0?b.verticalSquared/b.accelerationSquared:null};}
/** Caller uses the existing native trace validation and corrected replay preflight.
 * Equal weight per retained observation, NOT a time integral. No interpolation,
 * no FFT, no inferred stationarity, no Web/native alignment. */
export function nativeMotionContext(trace,corrected){
  if(corrected?.timeOrigin!=='native_arm'||!['observed-prefix','partial'].includes(corrected.status)||
    corrected.finishedAtOffsetMs!==trace?.duration_ms||!Array.isArray(corrected.motionWindows)||
    !Array.isArray(trace?.motion)||trace.motion.length<2||trace.motion.length>3000||
    trace.truncated!==false||trace.missing_orientation_samples!==0||
    corrected.sampleCount!==trace.motion.length)return unavailable('no-comparable-native-motion');
  const windows=corrected.motionWindows;
  let end=-Infinity;
  for(const w of windows){
    if(!finite(w.startOffsetMs)||!finite(w.endOffsetMs)||w.startOffsetMs<0||w.startOffsetMs<end||
      w.endOffsetMs<=w.startOffsetMs||w.endOffsetMs>trace.duration_ms)return unavailable('invalid-rhythm-windows');
    end=w.endOffsetMs;
  }
  const inside=bucket(),outside=bucket();
  let index=0,previous=-Infinity;
  for(const s of trace.motion){
    if(!finite(s.t_ms)||s.t_ms<0||s.t_ms<=previous||s.t_ms>trace.duration_ms||s.attitude_t_ms!==s.t_ms||
      ![s.ax,s.ay,s.az].every(finite)||![s.gravity_mps2,s.rotation_rate_rad_s].every(v=>Array.isArray(v)&&v.length===3&&v.every(finite)))
      return unavailable('invalid-native-sample');
    previous=s.t_ms;
    const g=norm(s.gravity_mps2),a=Math.hypot(s.ax,s.ay,s.az),r=norm(s.rotation_rate_rad_s);
    if(!finite(g)||g<=0||!finite(a)||!finite(r))return unavailable('invalid-gravity-or-motion');
    const [gx,gy,gz]=s.gravity_mps2.map(v=>v/g);
    const vertical=s.ax*gx+s.ay*gy+s.az*gz;
    const horizontal=Math.hypot(s.ay*gz-s.az*gy,s.az*gx-s.ax*gz,s.ax*gy-s.ay*gx);
    while(index<windows.length&&windows[index].endOffsetMs<s.t_ms)index++;
    const b=index<windows.length&&windows[index].startOffsetMs<=s.t_ms?inside:outside;
    b.samples++;b.accelerationSquared+=a*a;b.verticalSquared+=vertical*vertical;
    b.horizontalSquared+=horizontal*horizontal;b.rotationSquared+=r*r;
    if(![b.accelerationSquared,b.verticalSquared,b.horizontalSquared,b.rotationSquared].every(finite))
      return unavailable('nonfinite-motion-energy');
  }
  return {diagnosticOnly:true,timeOrigin:'native_arm',status:corrected.status,weighting:'retained-samples',
    windowSource:'native-corrected-rhythm',insideRhythmWindows:summarize(inside),outsideRhythmWindows:summarize(outside)};
}
