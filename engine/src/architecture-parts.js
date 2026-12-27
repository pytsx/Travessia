// Coordinates start at the lower left back corner, in metres. Pieces are
// disjoint prisms. A varying upper or lower edge is linear in local X.
export const kinds = Object.freeze({
  wall: [],
  floor: ['count', 'jitter'],
  stairs: ['count', 'railHeight'],
  ramp: ['count'],
  column: ['trim'],
  door: ['open'],
  window: ['open'],
  arch: ['count'],
  canopy: ['count'],
  roof: ['count'],
  facade: ['count', 'open'],
  fence: ['count'],
  walkway: ['count', 'rails', 'jitter'],
})
for (const options of Object.values(kinds)) Object.freeze(options)

// Deck datum is shared by walkable ports, steps and the physical floor.
export function deckHeight({ kind, size: [, height], railHeight = 0, rails = true }) {
  if (kind === 'stairs') {
    if (!Number.isFinite(railHeight)) throw RangeError('Altura de corrimão inválida')
    return height - railHeight
  }
  if (kind === 'walkway' && rails) return Math.min(0.22, height * 0.23)
  if (['floor', 'walkway', 'ramp'].includes(kind)) return height
  return null
}

export function components(
  {
    kind,
    size: [w, h, d],
    count,
    open = false,
    trim = false,
    rails = true,
    railHeight = 0,
    jitter = 0,
  },
  emit,
  sampleJoint,
  deck,
) {
  const requireSize = (ok) => {
    if (!ok) throw RangeError('Medidas incompatíveis com ' + kind)
  }
  const divisions = (defaultCount, min = 1, max = 64) => {
    const n = count === undefined ? defaultCount : count
    requireSize(Number.isInteger(n) && n >= min && n <= max)
    return n
  }
  function solid(slot, x, y, z, width, height, depth, topDelta = 0, bottomDelta = 0, cap = null) {
    emit({ slot, x, y, z, width, height, depth, topDelta, bottomDelta, cap })
  }
  // Vary shared joints, never board extents independently. Both outer
  // boundaries stay exactly on the modular grid, including the last plank.
  function boards(n, slot, thickness, minWidth) {
    requireSize(Number.isFinite(jitter) && jitter >= 0 && jitter <= 0.25)
    requireSize((w / n) * (1 - 2 * jitter) >= minWidth)
    let left = 0
    for (let i = 1; i <= n; i++) {
      const delta = jitter && i < n ? jitter * (2 * sampleJoint() - 1) : 0
      const right = i === n ? w : ((i + delta) * w) / n
      solid(slot, left, 0, 0, right - left, thickness, d)
      left = right
    }
  }
  function panel(x, y, width, height, door) {
    const f = Math.min(0.105, width * 0.1, height * 0.1)
    const a = width - 2 * f,
      b = height - f - (door ? 0 : f)
    const base = y + (door ? 0 : f)
    requireSize(f >= 0.035 && d >= 0.05)
    for (const edge of [x, x + width - f]) solid('frame', edge, y, 0, f, height, d)
    solid('frame', x + f, y + height - f, 0, a, f, d)
    if (!door) solid('frame', x + f, y, 0, a, f, d)
    if (open) return
    if (door) {
      const boards = 5
      for (let i = 0; i < boards; i++)
        solid('wood', x + f + (i * a) / boards, base, d * 0.28, a / boards, b, d * 0.44)
      solid('metal', x + width - f - a * 0.23, base + b * 0.46, d * 0.72, a * 0.16, 0.04, d * 0.22)
    } else {
      const bar = f * 0.52
      solid('frame', x + width / 2 - bar / 2, base, d * 0.22, bar, b, d * 0.56)
      for (const edge of [x + f, x + width / 2 + bar / 2])
        solid('glass', edge, base, d * 0.44, (a - bar) / 2, b, d * 0.12)
    }
  }
  function railing(z, depth, n, y, height) {
    const thick = Math.min(height * 0.1, 0.09, w / (n * 3))
    requireSize(thick >= 0.025 && depth >= 0.025)
    const step = (w - thick) / n
    for (let i = 0; i <= n; i++) solid('metal', step * i, y, z, thick, height - thick, depth)
    solid('wood', 0, y + height - thick, z, w, thick, depth)
    for (let i = 0; i < n; i++)
      solid(
        'metal',
        step * i + thick,
        y + height * 0.41,
        z + depth * 0.25,
        step - thick,
        thick * 0.65,
        depth * 0.5,
      )
  }
  switch (kind) {
    case 'wall':
      return solid('wall', 0, 0, 0, w, h, d)
    case 'floor': {
      const n = divisions(1)
      return boards(n, 'stone', h, 0.04)
    }
    case 'column': {
      if (!trim) return solid('stone', 0, 0, 0, w, h, d)
      const t = Math.min(h * 0.16, 0.16)
      requireSize(t >= 0.035)
      for (const y of [0, h - t]) solid('stone', 0, y, 0, w, t, d)
      return solid('wall', w * 0.13, t, d * 0.13, w * 0.74, h - 2 * t, d * 0.74)
    }
    case 'door':
    case 'window':
      return panel(0, 0, w, h, kind === 'door')
    case 'facade': {
      const n = divisions(3, 1, 12),
        bay = w / n
      requireSize(bay >= 0.8 && h >= 1)
      solid('wall', 0, 0, 0, w, h * 0.27, d)
      solid('wall', 0, h * 0.84, 0, w, h * 0.16, d)
      for (let i = 0; i <= n; i++) {
        const edge = i === 0 || i === n
        solid(
          'wall',
          Math.max(0, (i - 0.18) * bay),
          h * 0.27,
          0,
          bay * (edge ? 0.18 : 0.36),
          h * 0.57,
          d,
        )
        if (i < n) panel((i + 0.18) * bay, h * 0.27, bay * 0.64, h * 0.57, false)
      }
      return
    }
    case 'stairs': {
      requireSize(
        railHeight === 0 ||
          (Number.isFinite(railHeight) && railHeight >= 0.6 && railHeight <= 1.3 && d >= 1),
      )
      const climb = deck
      const n = divisions(Math.ceil(climb / 0.18), 2, 40),
        rise = climb / n,
        run = w / n
      requireSize(rise >= 0.04 && rise <= 0.24 && run >= 0.18)
      for (let i = 0; i < n; i++)
        solid('stone', run * i, 0, 0, run, (i + 1) * rise, d, 0, 0, {
          slot: 'wood',
          thickness: Math.min(0.055, rise * 0.32),
        })
      if (railHeight) {
        for (const near of [true, false]) {
          const z = near ? 0 : d - 0.08
          for (let i = 0; i < n; i++) {
            const tread = (i + 1) * rise
            solid(
              'metal',
              (i + 0.5) * run - 0.035,
              tread,
              near ? 0.08 : d - 0.15,
              0.07,
              railHeight - rise * 0.5 - 0.04,
              0.07,
            )
            for (let k = 0; k < 2; k++)
              solid(
                'wood',
                (i + k / 2) * run,
                railHeight + (i + k / 2) * rise - 0.09,
                z,
                run / 2,
                0.09,
                0.08,
                rise / 2,
                rise / 2,
              )
          }
        }
      }
      return
    }
    case 'ramp': {
      const lip = Math.min(h * 0.15, 0.025),
        dy = h - lip
      const n = divisions(Math.max(2, Math.ceil(dy / 0.08)), 2)
      requireSize(lip >= 0.01 && dy / w <= 0.5 && dy / n <= 0.08 + 1e-9)
      for (let i = 0; i < n; i++)
        solid('stone', (i * w) / n, 0, 0, w / n, lip + (dy * i) / n, d, dy / n)
      return
    }
    case 'arch': {
      const post = w * 0.14,
        rx = w / 2 - post,
        ry = Math.min(rx, h * 0.4),
        spring = h * 0.9 - ry
      const n = divisions(Math.max(6, Math.ceil(ry / 0.12)), 3, 32)
      requireSize(ry / n <= 0.12 + 1e-9 && post >= 0.08 && h >= 0.6)
      for (const x of [0, w - post]) solid('stone', x, 0, 0, post, h, d)
      // Equal rises bound vertical proxy error even at the spring line.
      const xAt = (i) => w / 2 - rx * Math.sqrt(1 - (i / n) ** 2)
      for (let i = 0; i < n; i++) {
        const x = xAt(i),
          width = xAt(i + 1) - x,
          y = spring + (ry * i) / n
        solid('wall', x, y, 0, width, h - y, d, 0, ry / n)
        solid('wall', w - x - width, y + ry / n, 0, width, h - y - ry / n, d, 0, -ry / n)
      }
      return
    }
    case 'canopy': {
      const n = divisions(6, 2, 32)
      requireSize(h >= 0.06 && w / n >= 0.08)
      for (let i = 0; i < n; i++)
        solid('wood', (i * (w - (w / n) * 0.32)) / (n - 1), 0, 0, (w / n) * 0.32, h * 0.56, d)
      return solid('metal', 0, h * 0.56, 0, w, h * 0.44, d)
    }
    case 'roof': {
      const edge = Math.min(0.2, h * 0.36),
        rise = h - edge
      const n = divisions(Math.max(2, Math.ceil(rise / 0.12)), 2, 32)
      requireSize(edge >= 0.06 && rise / n <= 0.12 + 1e-9 && w / (2 * n) >= 0.03)
      const dx = w / (2 * n),
        cap = { slot: 'tile', thickness: edge * 0.75 }
      for (let i = 0; i < n; i++) {
        const y = edge + (i * rise) / n
        solid('wall', i * dx, 0, 0, dx, y, d, rise / n, 0, cap)
        solid('wall', w - (i + 1) * dx, 0, 0, dx, y + rise / n, d, -rise / n, 0, cap)
      }
      return
    }
    case 'fence':
      return railing(0, d, divisions(Math.ceil(w / 1.4), 1, 24), 0, h)
    case 'walkway': {
      const n = divisions(Math.ceil(w / 0.32), 2, 48)
      requireSize(d >= 0.35 && (!rails || h >= 0.6))
      boards(n, 'wood', deck, 0.06)
      if (rails) {
        const depth = Math.min(0.085, d * 0.1)
        for (const z of [0, d - depth]) railing(z, depth, Math.ceil(w / 1.5), deck, h - deck)
      }
    }
  }
}
