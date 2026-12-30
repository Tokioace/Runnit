// The original 256px square ends at the GPS anchor. Extra transparent
// pixels on both sides and below capture the projected stride and shadow.
export const mapCanvasSize=352;
const paddingScale=mapCanvasSize/256;
const radians=Math.PI/180;

export function mapSun(bearing:number,pitch:number){
  // MapLibre rotates the world clockwise-to-up. Athlete coordinates are
  // right, up, towards the viewer. Keep the runner readable in plan view.
  const turn=bearing*radians;
  const c=Math.cos(turn),s=Math.sin(turn);
  const elevation=Math.max(12,Math.min(32,90-pitch))*radians;
  const up=Math.cos(elevation),depth=Math.sin(elevation);
  const x=-.57*c-.44*s,z=-.44*c+.57*s;
  return {
    up,depth,
    sunlight:[x,.72*up-z*depth,.72*depth+z*up] as const,
    shadow:[.23*c+.18*s,.18*c-.23*s] as const,
    // Compensate only for the camera's foreshortening of a standing body.
    span:2.04*paddingScale*up,
    ground:1-2/paddingScale,
  };
}
