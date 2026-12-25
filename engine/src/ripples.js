import * as T from 'three'
import { noise } from './physics.js'

// Seamless, mipmapped slope and microfoam texture. Generated once per active world.
export function waveTexture() {
  const n = 256,
    buf = new Uint8Array(n * n * 4)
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
  const tex = new T.DataTexture(buf, n, n)
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.needsUpdate = true
  return tex
}
