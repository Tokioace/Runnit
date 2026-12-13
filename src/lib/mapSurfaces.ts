import type { Map as GLMap } from 'maplibre-gl';

// Tileable, screen-scale surface details only. Shapes, heights and paths
// always come from the vector tiles. No network request or render loop.
const roofColors = {
  pearl: [198,222,235],
  zinc: [109,153,190],
  clay: [226,177,150],
} as const;
type Finish = 'glass' | 'concrete' | 'stone' | 'water' | 'grass' | keyof typeof roofColors;
export function mapFinish(finish: Finish) {
  // The neutral ground uses the same small tile as the three roof finishes.
  // Together they replace one 64px texture, keeping the whole set at 56 KiB.
  const size = finish === 'grass' || finish === 'water' ? 64 : 32;
  const data = new Uint8ClampedArray(size * size * 4);
  let seed = 41;
  const wave = Math.PI * 2 / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = seed * 16807 % 2147483647;
      const grain = seed / 2147483647 - 0.5;
      const i = 4 * (y * size + x);
      let r: number, g: number, b: number;
      if (finish === 'glass') {
        // Silver spandrels, blue reflective windows and narrow mullions.
        const panel = Math.floor(x / 4) * 7 + Math.floor(y / 8) * 11;
        const light = (panel % 5) * 5 + y % 8 * 4;
        const ledge = y % 8 === 0;
        const frame = x % 4 === 0;
        r = ledge ? 127 : frame ? 102 : 41 + light;
        g = ledge ? 171 : frame ? 162 : 99 + light;
        b = ledge ? 209 : frame ? 198 : 144 + light;
      } else if (finish === 'concrete') {
        const pane = (x % 8) < 5 && (y % 8) < 5;
        const light = (x % 16 < 8 ? 12 : 0) + (y % 8) * 4;
        r = pane ? 66 + light : 166;
        g = pane ? 98 + light : 183;
        b = pane ? 136 + light : 197;
      } else if (finish === 'water') {
        const ripple = Math.sin(wave * (y * 9 + x) + Math.cos(x * wave * 2) * 2);
        const sheen = Math.sin(wave * (y * 5 - x * 2) + ripple);
        const light = 27 * Math.max(0, ripple * sheen) + grain * 15;
        r = 9 + light; g = 148 + light; b = 214 + light;
      } else if (finish === 'grass') {
        const light = grain * 24 + Math.sin(x * 3 * wave + Math.sin(y * wave * 5)) * 13;
        r = 69 + light; g = 180 + light; b = 106 + light;
      } else if (finish==='pearl' || finish==='zinc' || finish==='clay') {
        // Shallow standing seams with a sunward lip and a darker return.
        // Cladding only: the source polygon remains the sole roof outline.
        const [red,green,blue] = roofColors[finish];
        const seam = (finish==='clay' ? y : x) % 8;
        const bevel = seam===0 ? -28 : seam===1 ? 23 : (seam % 2 ? 5 : -5);
        const cross = (finish==='clay' ? x : y) % 16;
        const light = bevel + (cross===0 ? -12 : cross===1 ? 8 : 0)
          + 11*Math.cos((x-y)*wave) + 10*grain;
        r=red+light; g=green+light; b=blue+light;
      } else {
        const light = grain * 17 + Math.cos((x - y) * wave) * 1.2;
        r = 74 + light; g = 126 + light; b = 143 + light;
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
          const tint = random() * 42 - d * 34 - (x+y)*3;
          data[i] = 38 + tint; data[i+1] = 132 + tint; data[i+2] = 74 + tint;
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
  if (!map.hasImage(id)) map.addImage(id, mapFinish(finish), {pixelRatio: finish === 'glass' || finish === 'concrete' ? 2 : 1});
  return id;
}
