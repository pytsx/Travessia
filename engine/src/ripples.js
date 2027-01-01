import * as T from 'three'
import { noise } from './physics.js'

// Seamless, mipmapped slope and microfoam. This recipe is seed-independent
// of the world. Cache only its canonical bytes, never a caller's mutable
// texture or Source: every world still owns a fresh copy and its disposal.
const n = 256
let canonicalPixels
function bakeWavePixels() {
  const buf = new Uint8Array(n * n * 4)
  for (let k = 0; k < 3; k++) {
    const sample = noise(1912 + k)
    for (let i = 0; i < n * n; i++) {
      const x = (i % n) / n,
        z = Math.floor(i / n) / n
      const f = (u, v) =>
        sample(u * 11, v * 11) * 0.54 + sample(u * 26, v * 26) * 0.28 + sample(u * 61, v * 61) * 0.18
      buf[4 * i + k] =
        128 +
        124 *
          ((1 - z) * ((1 - x) * f(x, z) + x * f(x - 1, z)) +
            z * ((1 - x) * f(x, z - 1) + x * f(x - 1, z - 1)))
    }
  }
  return buf
}
export function waveTexture() {
  const buf = (canonicalPixels ??= bakeWavePixels()).slice()
  const tex = new T.DataTexture(buf, n, n)
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.needsUpdate = true
  return tex
}
