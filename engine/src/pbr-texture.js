// Periodic value noise. No state, canvas, external textures or render loop.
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
function field(id, u, v, s, cloud, grain, fine, out) {
  let tone = grain,
    h = grain,
    grout = 0
  switch (id) {
    case 'wood': {
      const warp = noise(u, v, 3, 5, s + 100)
      const y = v + 0.051 * warp + 0.019 * cloud
      const line = 0.5 + 0.5 * Math.cos(tau * (17 * y + noise(u, y, 3, 21, s) * 0.62))
      const fibre = noise(u, y, 6, 101, s + 1)
      tone =
        0.43 +
        0.18 * line -
        0.36 * line ** 9 +
        0.83 * (fibre - 0.5) +
        0.28 * (warp - 0.5) +
        0.16 * (fine - 0.5)
      h = 0.35 + 0.26 * fibre - 0.13 * line ** 8
      break
    }
    case 'stone': {
      const p = (u + v) * 2 + 1.65 * cloud + 0.22 * grain + 0.055 * fine
      const vein = Math.abs(Math.sin(tau * p))
      tone =
        0.26 +
        0.58 * cloud +
        0.26 * (grain - 0.5) +
        0.42 * Math.exp(-vein * 14) -
        0.18 * Math.exp(-vein * 4)
      h = 0.55 * cloud + 0.26 * grain + 0.08 * fine
      break
    }
    case 'brick':
    case 'ceramic': {
      const brick = id === 'brick',
        cols = brick ? 3 : 4,
        rows = brick ? 6 : 4
      const y = v * rows,
        x = u * cols + (brick ? (Math.floor(y) % 2) * 0.5 : 0)
      const edge = Math.min(
        (0.5 - Math.abs(fract(x) - 0.5)) / cols,
        (0.5 - Math.abs(fract(y) - 0.5)) / rows,
      )
      const inside = ramp(
        brick ? 0.005 : 0.002,
        brick ? 0.016 : 0.009,
        edge + (brick ? 0.009 : 0) * (grain - 0.5),
      )
      const block = hash(Math.floor(x) % cols, Math.floor(y), s)
      grout = 1 - inside
      tone = 0.15 + 0.54 * block + 0.27 * (cloud - 0.5) + (brick ? 0.65 : 0.17) * (grain - 0.5)
      h = 0.57 * inside + (brick ? 0.32 : 0.05) * grain + 0.12 * block * inside
      break
    }
    case 'concrete': {
      const pit = ramp(0.77, 0.92, fine)
      tone = 0.5 + 0.55 * (cloud - 0.5) + 0.32 * (grain - 0.5) + 0.14 * (fine - 0.5) - 0.45 * pit
      h = 0.25 * cloud + 0.13 * grain + 0.08 * fine - 0.29 * pit
      break
    }
    case 'metal': {
      const scratch = noise(u, v, 3, 117, s)
      tone = 0.39 + 0.27 * scratch + 0.18 * cloud
      h = 0.31 + 0.33 * scratch + 0.04 * fine
      break
    }
    case 'glass':
      tone = 0.34 + 0.2 * cloud
      h = cloud * 0.1
      break
    case 'fabric': {
      const x = tau * 24 * u,
        y = tau * 24 * v
      const thread =
        Math.cos(2 * x) * (0.5 + 0.5 * Math.cos(x) * Math.cos(y)) +
        Math.cos(2 * y) * (0.5 - 0.5 * Math.cos(x) * Math.cos(y))
      tone = 0.5 + 0.36 * thread + 0.28 * (grain - 0.5) + 0.18 * (fine - 0.5)
      h = 0.5 + 0.21 * thread + 0.05 * fine
      break
    }
    case 'soil': {
      const grit = ramp(0.62, 0.87, grain)
      h = 0.35 * cloud + 0.22 * grain + 0.18 * fine + 0.25 * grit
      tone = h + 0.22 * (fine - 0.5) + 0.14 * (cloud - 0.5)
      break
    }
    case 'aged': {
      const pits = ramp(0.43, 0.57, 0.61 * cloud + 0.29 * grain + 0.1 * fine)
      tone = 0.08 + 0.81 * pits + 0.42 * (grain - 0.5)
      h = 0.39 * pits + 0.31 * grain + 0.18 * fine
      break
    }
  }
  out[0] = tone
  out[1] = h
  out[2] = grout
}
function rgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
}
function byte(x) {
  return Math.round(255 * clamp(x))
}
export function paint(r, n) {
  const count = n * n
  const color = new Uint8Array(4 * count),
    normal = new Uint8Array(4 * count),
    orm = new Uint8Array(4 * count)
  const heights = new Float32Array(count),
    a = [0, 0, 0],
    b = [0, 0, 0]
  const dark = rgb(r.color),
    light = rgb(r.accent),
    cement = [191, 183, 164],
    dust = [57, 43, 33],
    s = r.seed
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n,
        v = (y + 0.5) / n,
        i = y * n + x,
        k = i * 4
      const cloud =
        0.61 * noise(u, v, 4, 4, s) + 0.27 * noise(u, v, 9, 9, s + 1) + 0.12 * noise(u, v, 18, 18, s + 2)
      const grain = 0.58 * noise(u, v, 32, 32, s + 3) + 0.42 * noise(u, v, 63, 63, s + 4)
      const fine = noise(u, v, 109, 109, s + 5)
      field(r.preset, u, v, s, cloud, grain, fine, a)
      if (r.amount) field(r.blend, u, v, s, cloud, grain, fine, b)
      const height = mix(a[1], b[1], r.amount),
        joint = mix(a[2], b[2], r.amount)
      const stain = noise(u, v, 7, 7, s + 27) * 0.42 + grain * 0.32 + fine * 0.14 + 0.12 * (1 - height)
      const dirt = r.dirt * ramp(0.43 - 0.25 * r.dirt, 0.81 - 0.22 * r.dirt, stain + 0.18 * joint)
      const scar =
        r.wear * ramp(0.51 - 0.29 * r.wear, 0.79 - 0.15 * r.wear, 1 - stain + 0.24 * (height - 0.5))
      const tone = clamp(0.5 + (mix(a[0], b[0], r.amount) - 0.5) * (0.35 + 0.95 * r.variation))
      for (let c = 0; c < 3; c++) {
        const base = mix(dark[c], light[c], tone)
        const dry = mix(base, cement[c] * (0.86 + 0.24 * grain), joint)
        color[k + c] = Math.round(
          clamp(mix(mix(dry, 238, scar * 0.61), dust[c], dirt * 0.87) / 255) * 255,
        )
      }
      heights[i] = height - 0.2 * scar + 0.08 * dirt
      orm[k] = 255
      orm[k + 1] = byte(
        r.roughness + 0.14 * (grain - 0.5) * r.variation + 0.38 * dirt + 0.22 * scar + 0.35 * joint,
      )
      orm[k + 2] = byte(r.metalness * (1 - 0.84 * dirt) * (1 - 0.76 * scar) * (1 - joint))
      color[k + 3] = orm[k + 3] = normal[k + 3] = 255
    }
  // Central differences in UV units. Wrap each axis independently.
  const slope = n * r.relief * 0.022
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = 4 * (y * n + x)
      const dx = (heights[y * n + ((x + n - 1) % n)] - heights[y * n + ((x + 1) % n)]) * slope
      const dy = (heights[((y + n - 1) % n) * n + x] - heights[((y + 1) % n) * n + x]) * slope
      const inv = 1 / Math.sqrt(1 + dx * dx + dy * dy)
      normal[i] = byte(0.5 + 0.5 * dx * inv)
      normal[i + 1] = byte(0.5 + 0.5 * dy * inv)
      normal[i + 2] = byte(0.5 + 0.5 * inv)
    }
  return [color, normal, orm]
}
