// Offline V11 adapter. Core Motion reference-to-device matrix, row-major.
export const ATTITUDE_FRAME = 'reference-to-device-v1';
const TOLERANCE = 0.001;

/** A proper rotation: orthonormal rows and determinant +1. Do not repair
 * invalid matrices or infer missing orientation. */
export function isProperAttitudeMatrix(m) {
  if(!Array.isArray(m)||m.length!==9||!Array.from(m).every(Number.isFinite))return false;
  for(let i=0;i<3;i++)for(let j=i;j<3;j++){
    const dot=m[3*i]*m[3*j]+m[3*i+1]*m[3*j+1]+m[3*i+2]*m[3*j+2];
    if(Math.abs(dot-Number(i===j))>TOLERANCE)return false;
  }
  const det=m[0]*(m[4]*m[8]-m[5]*m[7])-m[1]*(m[3]*m[8]-m[5]*m[6])+m[2]*(m[3]*m[7]-m[4]*m[6]);
  return Number.isFinite(det)&&Math.abs(det-1)<=TOLERANCE;
}

/** Port of V11 reference_trace. Preserve measured magnitude, timestamps
 * and vertical component. This is a fixed reference frame, NOT geographic
 * ENU. No gravity subtraction, scale conversion, interpolation or smoothing.
 * Caller validates native export structure before invoking this adapter. */
export function referenceMotion(trace) {
  if(trace?.attitude_frame!==ATTITUDE_FRAME||!Array.isArray(trace.motion)||
    trace.motion.length===0||trace.motion.length>3000)return null;
  const converted=[];
  for(const s of trace.motion){
    if(!s||!Number.isFinite(s.t_ms)||s.attitude_t_ms!==s.t_ms||
      ![s.ax,s.ay,s.az].every(Number.isFinite)||!isProperAttitudeMatrix(s.attitude_matrix))return null;
    const m=s.attitude_matrix,{ax:x,ay:y,az:z}=s;
    const ax=m[0]*x+m[3]*y+m[6]*z;
    const ay=m[1]*x+m[4]*y+m[7]*z;
    const az=m[2]*x+m[5]*y+m[8]*z;
    if(![ax,ay,az].every(Number.isFinite))return null;
    converted.push({...s,ax,ay,az});
  }
  return converted;
}
