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
function stride(phase:number, far:number, ready:number, cycle:typeof gait | typeof walk = gait) {
  const pos = ((phase + far*.5) % 1) * cycle.length;
  const i = Math.floor(pos);
  // Cyclic cubic Hermite. Matching angular velocity at the loop seam keeps
  // the elbows and heel recovery smooth even through a slow-motion cut.
  const k=pos-i;
  const before=cycle[(i+cycle.length-1)%cycle.length];
  const a=cycle[i],b=cycle[(i+1)%cycle.length],after=cycle[(i+2)%cycle.length];
  const [hip,knee,foot,shoulder,elbow] = a.map((v,j) => {
    const m=(b[j]-before[j])*.5, n=(after[j]-v)*.5;
    const value=lerp(v,b[j],k*k*(3-2*k)) + k*(1-k)*((1-k)*m-k*n);
    return lerp(value,grounded[far][j],ready);
  });
  const reach = 91*Math.cos(hip*rad) + 86*Math.cos(knee*rad) +
    Math.max(43*Math.sin(foot*rad)+12*Math.cos(foot*rad), -11*Math.sin(foot*rad)+16*Math.cos(foot*rad));
  return { hip,knee,foot,shoulder,elbow,reach };
}
export function filmPose(phase:number, ready:number, lean:number) {
  const near = stride(phase,0,ready), far = stride(phase,1,ready);
  const lift = Math.sin((phase*2-.45)*2*Math.PI);
  const rise = Math.max(near.reach, far.reach, lerp(184+8*lift,148,ready));
  const tilt = lerp(14+lean*16+lift*2.7,99,ready);
  return {
    y:376-rise,
    tilt,
    nod:lerp(12+lift*1.4+lean*10,44,ready),
    shoulderX:94*Math.sin(tilt*rad),
    shoulderY:-94*Math.cos(tilt*rad),
    near,far,
  };
}

// Knee to ankle in camera-independent track coordinates. After toe-off
// the heel clears the outside of the thigh. The calf turns about the
// planted knee axis, keeping shin length and sole height unchanged.
export function heelRecovery(knee:number,clearance:number,side:number){
  const u=Math.min(1,Math.max(0,(clearance-7)/56))
  const flex=Math.min(1,Math.max(0,(knee-32)/48))
  // The heel folds back towards the shorts at maximum recovery.
  const tuck=Math.min(1,Math.max(0,(clearance-88)/24))
  const turn=(.218-.067*tuck*tuck*(3-2*tuck))*side*u*u*(3-2*u)*flex*flex*(3-2*flex)
  const reach=86*Math.sin(knee*rad)
  return {x:-reach*Math.cos(turn),y:-86*Math.cos(knee*rad),z:reach*Math.sin(turn),turn}
}

// A victory walk has a longer support phase, low heels and much less elbow
// flexion than the sprint. The approach is filmed in silhouette, slow motion.
const walk = [
  [-24,-21,-15, 23,  3],
  [-21, -6,  0, 20, -1],
  [-13,  2,  0, 11,-10],
  [ -3,  7,  0, -6,-28],
  [  7, 10,  0,-16,-40],
  [ 15, 19, 13,-23,-46],
  [ 14, 38, 42,-20,-42],
  [ -7, 49, 39,-12,-30],
  [-20, 32, 18,  6,-15],
  [-26, -5, -2, 18, -1],
] as const;
export function victoryPose(phase:number) {
  const near=stride(phase,0,0,walk),far=stride(phase,1,0,walk);
  return {near,far,y:376-Math.max(near.reach,far.reach),tilt:3,nod:-4,shoulderX:5,shoulderY:-94};
}

// The one-second reveal is framed frontally. Zak draws a fist to his
// chest, the runner punches the air, Zoe lifts a fist beside her visor.
// Endpoints use the vertex shader's Z → X → Y order so a raised elbow
// stays attached throughout the swing and in the wet track reflection.
export function victoryArm(t:number,lane:number,side:number,limb:{shoulder:number;elbow:number}){
  const active=side===(lane===2?1:-1);
  const start=[.03,.12,.25][lane];
  const phase=Math.min(1,Math.max(0,(t-start)/.46));
  const wave=phase*phase*(3-2*phase);
  const overshoot=Math.sin(Math.PI*phase);
  const strength=active?wave:0;
  // Let the fist fall back into the next step. Stagger the peaks so the
  // two coaches respond to the winner instead of hitting the same pose.
  const recoil=Math.sin(Math.min(1,Math.max(0,(t-start-.41)/.57))*Math.PI);
  const upper=lerp(limb.shoulder,[-42,-148,-70][lane]+recoil*[7,19,21][lane],strength);
  const lower=lerp(limb.elbow,[-100,-174,-159][lane]+recoil*[5,16,24][lane],strength)-overshoot*(active?19:0);
  const yaw=-side*strength*[.01,1.04,.58][lane];
  const bank=-side*(active?.19*(1-strength)+.16*overshoot:.115);
  const wrist=side*(.31*Math.max(0,-Math.sin(lower*rad))*(1-strength)+strength*[.91,.12,.5][lane]);
  const tilt=side*(active?strength*[.16,-.16,.13][lane]:.15);
  const x=-61*Math.sin(upper*rad),y=-61*Math.cos(upper*rad);
  const z=y*Math.sin(bank);
  const end=[x*Math.cos(yaw)+z*Math.sin(yaw),y*Math.cos(bank),z*Math.cos(yaw)-x*Math.sin(yaw)];
  return {upper,lower,yaw,bank,wrist,tilt,end};
}
