// Deterministic synthetic motion only. Pulse centers are not measured feet.
// Shared by transition regressions and the opt-in sensitivity report.
export const pulses=(centers)=>Array.from({length:Math.floor((centers.at(-1)+3500)*.06)},(_,i)=>{
 const timestampMs=Math.round(i*1000/60);
 const ax=centers.reduce((m,c)=>Math.max(m,Math.abs(timestampMs-c)<90?7*Math.cos((timestampMs-c)/90*Math.PI/2):0),0);
 return {timestampMs,ax,ay:0,az:0,accelerationMagnitudeMps2:Math.abs(ax)};
});
export const profiles=[
 Array.from({length:10},(_,i)=>1000+i*1100),
 [1000,2500,3800,4900,5800,6550,7150,7650,8100,8500,8900,9300],
 [1000,1400,1800,2200,2700,3300,4050,4950,6050,7350,8850],
 [1000,2300,3600,4900,5300,5700,6100,6500,6900,7300,8600,9900,11200,11600,12000,12400,12800,13200,13600],
 [1000,2100,3200,4300,5400,10000,11100,12200,13300,14400],
];

export const additionalProfiles=[
 {name:'additional-braking',centers:[900,1330,1800,2300,2890,3610,4450,5470,6620,7930,9510]},
 {name:'additional-restart',centers:[700,1860,2970,4250,5410,9100,10100,11190,12410,13750]},
];
export const controlSamples=(name)=> {
 const cases={
  still:()=>[0,0,0],
  isolated:t=>[Math.abs(t-3000)<90?7:0,0,0],
  'constant-magnitude-rotation':t=>[3*Math.cos(t/1000*2*Math.PI),3*Math.sin(t/1000*2*Math.PI),0],
  'rhythmic-hand-motion':t=>[t%1100<180?7:0,0,0],
  'irregular-hand-motion':t=>[[1000,3100,4400,6800,7200,10000].some(c=>Math.abs(t-c)<90)?7:0,0,0],
 };
 if(!Object.prototype.hasOwnProperty.call(cases,name))throw new RangeError('Unknown synthetic control');
 return Array.from({length:840},(_,i)=>{
  const timestampMs=Math.round(i*1000/60),[ax,ay,az]=cases[name](timestampMs);
  return {timestampMs,ax,ay,az,accelerationMagnitudeMps2:Math.hypot(ax,ay,az)};
 });
};
export const controlNames=['still','isolated','constant-magnitude-rotation','rhythmic-hand-motion','irregular-hand-motion'];
