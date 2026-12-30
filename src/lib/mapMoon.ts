const rad=Math.PI/180;
const {sin,cos,atan2,hypot}=Math;

/** Dominant periodic terms of the lunar orbit (Meeus, Astronomical
 * Algorithms, ch. 47). Angles in radians, centre-to-centre range in km.
 * The small terms omitted here are immaterial at map icon scale. */
function orbit(t:number) {
  const l=rad*(218.31645+t*(481267.881234-.001579*t)); // mean lunar longitude
  const d=rad*(297.85019+t*(445267.111403-.001882*t)); // elongation
  const m=rad*(357.52911+t*(35999.050291-.000154*t)); // solar anomaly
  const a=rad*(134.96340+t*(477198.867506+.008741*t)); // lunar anomaly
  const f=rad*(93.27210+t*(483202.017523-.003654*t)); // argument of latitude
  const sun=rad*(280.46646+t*(36000.76983+.000303*t)+
    (1.91460-.004817*t)*sin(m)+.019993*sin(2*m)+.000289*sin(3*m));
  const lon=l+rad*(
    6.288774*sin(a)+1.274027*sin(2*d-a)+.658314*sin(2*d)+.213618*sin(2*a)-
    .185116*sin(m)-.114332*sin(2*f)+.058793*sin(2*d-2*a)+.057066*sin(2*d-m-a)+
    .053322*sin(2*d+a)+.045758*sin(2*d-m)-.040923*sin(m-a)-.034720*sin(d)-
    .030383*sin(m+a)+.015327*sin(2*d-2*f)-.012528*sin(a+2*f)+.010980*sin(a-2*f)+
    .010675*sin(4*d-a)+.010034*sin(3*a)+.008548*sin(4*d-2*a)-.007888*sin(2*d+m-a));
  const lat=rad*(
    5.128122*sin(f)+.280602*sin(a+f)+.277693*sin(a-f)+.173237*sin(2*d-f)+
    .055413*sin(2*d-a+f)+.046271*sin(2*d-a-f)+.032573*sin(2*d+f)+
    .017198*sin(2*a+f)+.009267*sin(2*d+a-f)+.008823*sin(2*a-f)+
    .008247*sin(2*d-m-f)+.004323*sin(2*d-2*a-f)+.004200*sin(2*d+a+f));
  const distance=385000.56-20905*cos(a)-3699*cos(2*d-a)-2956*cos(2*d)-570*cos(2*a)+
    246*cos(2*d-2*a)-152*cos(2*d-m-a)-171*cos(2*d+a)-205*cos(2*d-m);
  return {lon,lat,distance,sun};
}

/** UTC milliseconds, east-positive longitude. Altitude is the geometric
 * topocentric centre in degrees, without refraction or a terrain estimate.
 * Rotate a right-lit disc by angle CSS degrees (+90 lights the bottom). */
export function mapMoon(lat:number,lng:number,epochMs:number){
  if(![lat,lng,epochMs].every(Number.isFinite)||Math.abs(lat)>90||Math.abs(epochMs)>8.64e15)
    return {altitude:-90,illumination:0,waxing:false,angle:0};
  const days=epochMs/86400000-10957.5;
  // Orbital time approximates modern TT. Earth rotation stays on UTC.
  const t=(days+69.184/86400)/36525;
  const moon=orbit(t);
  const tilt=rad*(23.43929-.013004*t);
  const sidereal=rad*(280.46061837+360.98564736629*days+.000388*t*t+lng%360);
  const phi=lat*rad;
  function local(longitude:number,latitude:number){
    const x=cos(longitude)*cos(latitude),y=sin(longitude)*cos(latitude),z=sin(latitude);
    const meridian=x*cos(sidereal)+(y*cos(tilt)-z*sin(tilt))*sin(sidereal);
    const pole=y*sin(tilt)+z*cos(tilt);
    return {
      east:-x*sin(sidereal)+(y*cos(tilt)-z*sin(tilt))*cos(sidereal),
      north:pole*cos(phi)-meridian*sin(phi),up:pole*sin(phi)+meridian*cos(phi),
    };
  }
  const body=local(moon.lon,moon.lat),sun=local(moon.sun,0);
  // Subtract the observer's radius before testing the horizon. Lunar
  // parallax near moonrise can be almost a full degree.
  const altitude=atan2(body.up-6371/moon.distance,hypot(body.east,body.north));
  const azimuth=atan2(body.east,body.north);
  const right=sun.east*cos(azimuth)-sun.north*sin(azimuth);
  const up=sun.up*cos(altitude)-(sun.east*sin(azimuth)+sun.north*cos(azimuth))*sin(altitude);
  const separation=moon.lon-moon.sun;
  const dot=cos(moon.lat)*cos(separation);
  const ratio=moon.distance/149597870.7;
  const phaseCos=(ratio-dot)/Math.sqrt(1+ratio*ratio-2*ratio*dot);
  return {
    altitude:altitude/rad,illumination:Math.max(0,Math.min(1,(1+phaseCos)/2)),
    waxing:sin(separation)>0,angle:atan2(-up,right)/rad,
  };
}
