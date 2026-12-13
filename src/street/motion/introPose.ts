// Display rig in the intro's local coordinate space. Each joint angle is in
// degrees from the vertical. Both legs share a cycle, half a stride apart.
// The weight-bearing hip height follows the contact shoe so it stays planted.
const gait = [
  // femur, tibia, foot, humerus, forearm
  [-26,   2,   0,  55,  -27], // touchdown
  [-17,  24,   0,  24,  -64], // support
  [ 15,  29,  31, -15, -102], // push
  [ 27,  68,  68, -44, -129],
  [ 12, 116,  79, -42, -133],
  [ -7, 136,  96, -19, -112],
  [-37, 113,  92,  14,  -78],
  [-65,  69,  54,  53,  -36],
  [-74,  21,  15,  80,  -11], // knee drive
  [-56,  -5,  -6,  82,   -9],
] as const;
const rad = Math.PI / 180;
const grounded = [
  [-54, 28, 12, -15, -1],
  [ 33, 68, 57, 13, 1],
];
const lerp = (a:number,b:number,t:number) => a+(b-a)*t;
function stride(phase:number, far:number, ready:number) {
  const pos = ((phase + far*.5) % 1) * gait.length;
  const i = Math.floor(pos);
  const a = gait[i], b = gait[(i+1)%gait.length];
  const [hip,knee,foot,shoulder,elbow] = a.map((v,j) => lerp(lerp(v,b[j],pos-i),grounded[far][j],ready));
  const reach = 91*Math.cos(hip*rad) + 86*Math.cos(knee*rad) +
    Math.max(43*Math.sin(foot*rad)+12*Math.cos(foot*rad), -11*Math.sin(foot*rad)+16*Math.cos(foot*rad));
  return { hip,knee,foot,shoulder,elbow,reach };
}
export function filmPose(phase:number, ready:number, lean:number) {
  const near = stride(phase,0,ready), far = stride(phase,1,ready);
  const lift = Math.sin((phase*2-.45)*2*Math.PI);
  const rise = Math.max(near.reach, far.reach, lerp(184+8*lift,148,ready));
  const tilt = lerp(20+lean*12+lift*1.8,99,ready);
  return {
    y:376-rise,
    tilt,
    nod:lerp(22+lift*1.4+lean*8,45,ready),
    shoulderX:94*Math.sin(tilt*rad),
    shoulderY:-94*Math.cos(tilt*rad),
    near,far,
  };
}
