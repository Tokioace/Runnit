import type { Map as GLMap } from 'maplibre-gl';

// Tileable, screen-scale surface details only. Footprints and paths
// always come from the vector tiles. No network request or render loop.
type Finish = 'water' | 'grass' | 'meadow';
export function mapFinish(finish: Finish) {
  // Three seamless tiles. Sunlit foliage and water are anchored to
  // map coordinates and do not require animation or texture downloads.
  const size = finish==='grass' ? 64 : 128;
  const data = new Uint8ClampedArray(size * size * 4);
  let seed = 41;
  const wave = Math.PI * 2 / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = seed * 16807 % 2147483647;
      const grain = seed / 2147483647 - 0.5;
      const i = 4 * (y * size + x);
      let r: number, g: number, b: number;
      if (finish === 'water') {
        const u=x*wave, v=y*wave;
        const swell=Math.sin(v*3+Math.sin(u*2))*.5+Math.cos(u-v)*.5;
        const ripple=Math.sin(v*11+u+Math.sin(u*4+v)*1.6);
        const sheen=Math.sin(v*17-u*3+1.6*Math.sin(u*3+v*2)+ripple);
        const sparkle=135*Math.max(0, ripple*sheen)**5;
        r=2+sparkle; g=158+40*swell+sparkle+11*ripple; b=247+12*swell+sparkle;
      } else if (finish === 'meadow') {
        const u=x*wave, v=y*wave;
        const t=Math.sin(u+v+.85*Math.sin(v*2))+Math.cos(v-u)+.5*Math.cos(u*2-v*3);
        const sun=9*t+grain*7;
        r=105+sun*1.6; g=222+sun*.75; b=105-sun;
      } else {
        const light=grain*10 + Math.sin(x*3*wave+Math.sin(y*wave*5))*8;
        r=145+light; g=230+light; b=51+light;
      }
      data[i] = r; data[i+1] = g; data[i+2] = b; data[i+3] = 255;
    }
  }
  if (finish === 'grass') {
    // Mottled shade on actual parks only. Wrap both edges for seamless tiling.
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let patch = 0; patch < 21; patch++) {
      const px = Math.floor(random() * size), py = Math.floor(random() * size);
      const radius = 3 + random() * 5;
      for (let y = -8; y <= 10; y++) for (let x = -8; x <= 10; x++) {
        const i = 4 * (((py+y+size)%size) * size + (px+x+size)%size);
        const d = Math.hypot(x, y) / radius;
        if (d < 1) {
          const tint = random()*12 + Math.sqrt(1-d*d)*56 - (x+y)*5;
          data[i] = 37+tint; data[i+1] = 164+tint; data[i+2] = 55+tint*.4;
        } else if (Math.hypot(x-2, y-2) < radius) {
          data[i] *= 0.6; data[i+1] *= 0.65; data[i+2] *= 0.8;
        }
      }
    }
  }
  return {width: size, height: size, data};
}

export function registerFinish(map: GLMap, finish: Finish) {
  const id = 'runnit-surface-' + finish;
  if (!map.hasImage(id)) map.addImage(id, mapFinish(finish), {pixelRatio:1});
  return id;
}
