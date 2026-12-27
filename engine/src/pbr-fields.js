const tau = 2 * Math.PI
const fract = (x) => x - Math.floor(x)
const clamp = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => x * x * (3 - 2 * x)
const ramp = (a, b, x) => smooth(clamp((x - a) / (b - a)))
const mix = (a, b, t) => a + (b - a) * t
function hash(x, y, seed) {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ seed
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise(u, v, w, h, s) {
  const x = u * w,
    y = v * h,
    fx = smooth(fract(x)),
    fy = smooth(fract(y))
  const i = ((Math.floor(x) % w) + w) % w,
    j = ((Math.floor(y) % h) + h) % h
  const a = (i + 1) % w,
    b = (j + 1) % h
  return mix(mix(hash(i, j, s), hash(a, j, s), fx), mix(hash(i, b, s), hash(a, b, s), fx), fy)
}
export { tau, fract, clamp, ramp, mix, hash, noise }
