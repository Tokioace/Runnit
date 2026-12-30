// The same bind-space deformation runs before the idle, welcome and race
// poses. Coordinates are relative to the authored eye line of each head.
// Move the underlying skin and the separate eye, eyelid, brow and lip
// meshes together. Keep local (blink coordinates) and joint weights intact.
export const faceFit=/* glsl */`
void sculpt(inout vec3 p,inout vec3 normal,inout vec3 dye,int part,int face,float eyeLine){
  // Cheek breadth, jaw breadth, chin drop (m), bridge projection (m).
  vec4 skull;
  // Eye spacing (m), opening, outer corner slope, brow lift (m).
  vec4 gaze;
  // Mouth width, lip height, smile at corners (m), nose width.
  vec4 lips;
  vec3 iris;
  if(face==3){ // Rund
    skull=vec4(.086,.075,-.010,-.006);
    gaze=vec4(.002,1.26,-.09,.003);
    lips=vec4(.93,1.19,.004,1.20);
    iris=vec3(.11,.49,.42);
  }else if(face==4){ // Diamant
    skull=vec4(.077,-.145,.004,.004);
    gaze=vec4(.001,.92,.128,.002);
    lips=vec4(1.10,1.08,-.002,.90);
    iris=vec3(.23,.48,.74);
  }else if(face==5){ // Kantig
    skull=vec4(-.016,.111,.003,.003);
    gaze=vec4(-.002,.86,.05,-.001);
    lips=vec4(.91,.85,-.0048,1.15);
    iris=vec3(.46,.26,.12);
  }else if(face==6){ // Herz
    skull=vec4(.055,-.14,-.008,-.004);
    gaze=vec4(.0027,1.20,.06,.003);
    lips=vec4(1.02,1.20,.003,.84);
    iris=vec3(.38,.57,.26);
  }else if(face==7){ // Lang
    skull=vec4(-.072,-.075,.008,.006);
    gaze=vec4(-.001,1.04,-.11,.004);
    lips=vec4(.945,1.06,-.003,.91);
    iris=vec3(.32,.43,.58);
  }else{ // Breit
    skull=vec4(.071,.11,-.006,-.005);
    gaze=vec4(.004,.88,.10,-.001);
    lips=vec4(1.09,1.16,.002,1.27);
    iris=vec3(.65,.39,.11);
  }
  float y=p.y-eyeLine,x=abs(p.x);
  float front=smoothstep(.046,.108,p.z);
  float faceMask=smoothstep(.018,.087,p.z)*(1.-smoothstep(.0,.032,y));
  float jaw=1.-smoothstep(-.094,-.023,y);
  float width=1.+faceMask*mix(skull.x,skull.y,jaw);
  // Keep the neck, temples, ear attachments and the visor fixed.
  p.x*=width;
  normal.x/=width;
  p.y-=front*jaw*skull.z*smoothstep(.053,.108,-y);
  float eyes=front*(1.-smoothstep(.019,.037,abs(y-.006)))*smoothstep(.002,.016,x)*(1.-smoothstep(.049,.073,x));
  float brow=smoothstep(.008,.015,y);
  p.x+=sign(p.x)*gaze.x*eyes;
  p.y+=eyes*(mix(y*(gaze.y-1.),gaze.w,brow)+gaze.z*(x-.033));
  float nose=front*(1.-smoothstep(.008,.032,x))*(1.-smoothstep(.008,.031,abs(y+.033)));
  p.z+=nose*skull.w;
  p.x+=nose*(lips.w-1.)*p.x;
  float mouth=front*(1.-smoothstep(.012,.025,abs(y+.070)))*(1.-smoothstep(.031,.054,x));
  p.x+=mouth*(lips.x-1.)*p.x;
  p.y+=mouth*((y+.070)*(lips.y-1.)+lips.z*smoothstep(.003,.029,x));
  // The RCB2 eye whites, iris, pupil and catchlights have distinct dyes.
  if(part==9&&rgb.r>.47&&rgb.r<.59)dye=iris;
  if(part==4&&y>.005&&hairColor.r>0.)dye=mix(rgb,hairColor,.32);
  if(part==4&&y<-.04&&rgb.r>.48&&rgb.r<.87){
    vec3 lip=face==4?vec3(.64,.12,.27):face==6?vec3(.87,.24,.31):vec3(.66,.27,.22);
    dye=mix(rgb,lip,.58);
  }
}
`;
