// Bake the Studio projection mask in the existing 320 px portrait inset.
// glTF's base colour multiplies the texture by vertex colours. It cannot
// interpolate between a flat complexion and a portrait like our shader.
export function portraitMask({ vertices: v, indices }) {
  const size = 320
  const coverage = new Uint8Array(size * size)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 12, b = indices[i + 1] * 12, c = indices[i + 2] * 12
    const ma = v[a + 7], mb = v[b + 7], mc = v[c + 7]
    if (!(ma || mb || mc)) continue
    // Tile origin (96,160) inside the 512 px quadrant. Pixel centres are
    // half a texel from the left and upper edges.
    const ax = v[a + 9] * 512 - 96.5, ay = v[a + 10] * 512 - 160.5
    const bx = v[b + 9] * 512 - 96.5, by = v[b + 10] * 512 - 160.5
    const cx = v[c + 9] * 512 - 96.5, cy = v[c + 10] * 512 - 160.5
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (!det) continue
    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx)))
    const right = Math.min(size - 1, Math.floor(Math.max(ax, bx, cx)))
    const top = Math.max(0, Math.ceil(Math.min(ay, by, cy)))
    const bottom = Math.min(size - 1, Math.floor(Math.max(ay, by, cy)))
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
      const bWeight = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det
      const cWeight = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / det
      const aWeight = 1 - bWeight - cWeight
      if (Math.min(aWeight, bWeight, cWeight) < -1e-7) continue
      // A fold near a nostril may project to the same texel twice.
      const alpha = Math.round(255 * (aWeight * ma + bWeight * mb + cWeight * mc))
      const pixel = y * size + x
      coverage[pixel] = Math.max(coverage[pixel], alpha)
    }
  }
  return coverage
}

// Match the Studio shader's sRGB mix before the glTF colour conversion.
export function blendPortrait(pixels, skin, coverage) {
  if (coverage.length !== 320 * 320 || pixels.length !== 4 * coverage.length) {
    throw new RangeError('Invalid portrait inset')
  }
  for (let i = 0; i < coverage.length; i++) {
    const alpha = coverage[i] / 255
    for (let k = 0; k < 3; k++) pixels[4*i+k] = skin[k] * (1-alpha) + pixels[4*i+k] * alpha
  }
}
