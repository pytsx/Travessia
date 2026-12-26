import { group, PI } from './arte.js'
import * as T from '@travessia/engine/three'

const bronze = '@#b68b51',
  silver = '@#a9bfd6',
  steel = '@#344260',
  leather = '#38251f'
const enamel = '!#52dcfe',
  amber = '!#ffd788'

// The central rose and pairs of swept quillons use the same three-leaf
// motif as the spell above the pilgrim's palm.
export function pilgrimSword(a, hand) {
  const root = group(hand)
  const mesh = a.mesh.bind(a, root)
  mesh('rod', leather, 0, -0.134, 0, 0.026, 0.28, 0.026)
  for (let j = 0; j < 12; j++)
    mesh(
      'rod',
      j % 3 === 0 ? bronze : steel,
      0,
      -0.024 - j * 0.021,
      0,
      0.027,
      0.005,
      0.027,
    ).rotation.z = 0.14
  mesh('diamond', steel, 0, -0.293, 0, 0.047, 0.076, 0.047)
  mesh('rod', bronze, 0, -0.278, 0, 0.044, 0.011, 0.044)
  mesh('diamond', enamel, 0, -0.31, 0.033, 0.014, 0.021, 0.012)
  mesh('rod', bronze, 0, 0.004, 0, 0.041, 0.04, 0.041)
  for (const s of [-1, 1]) {
    // Faceted blade, dark fuller and a narrow polished cutting edge.
    for (const face of [1, -1]) {
      a.panel(
        root,
        [
          [0, 0.02, 0.014 * face],
          [s * 0.039, 0.1, 0],
          [s * 0.024, 0.89, 0],
          [0, 1.07, 0],
        ],
        s > 0 ? silver : '@#72869d',
      )
      a.panel(
        root,
        [
          [s * 0.039, 0.1, 0],
          [s * 0.043, 0.1, 0],
          [s * 0.026, 0.89, 0],
          [0, 1.07, 0],
          [s * 0.024, 0.89, 0],
        ],
        '!#cfecf9',
      )
      a.panel(
        root,
        [
          [0, 0.075, face * 0.017],
          [s * 0.014, 0.14, face * 0.012],
          [0, 0.83, 0.004 * face],
        ],
        steel,
      )
    }
    const path = [
      [0.017, 0.012],
      [0.061, 0.028],
      [0.112, 0.021],
      [0.157, 0.045],
      [0.195, 0.104],
    ]
    for (let j = 1; j < path.length; j++) {
      const [x, y] = path[j - 1],
        [X, Y] = path[j]
      a.beam(
        root,
        [s * x, y, 0],
        [s * X, Y, 0],
        0.038 - j * 0.005,
        steel,
        j === 4 ? 'spike' : 'rod',
      )
      a.beam(
        root,
        [s * x, y + 0.013, 0.031 - j * 0.004],
        [s * X, Y + 0.013, 0.027 - j * 0.004],
        0.006,
        bronze,
        'rod',
      )
      a.beam(
        root,
        [s * x, y - 0.012, 0.029 - j * 0.004],
        [s * X, Y - 0.012, 0.026 - j * 0.004],
        0.004,
        bronze,
        'rod',
      )
    }
    a.beam(root, [s * 0.036, 0.103, 0], [s * 0.129, 0.027, 0], 0.01, bronze)
    a.beam(root, [s * 0.023, 0.018, 0.026], [s * 0.128, 0.038, 0.012], 0.005, amber, 'spike')
    mesh('diamond', bronze, s * 0.122, 0.033, 0.019, 0.019, 0.032, 0.011).rotation.z = -s * 0.62
    mesh('diamond', enamel, s * 0.122, 0.033, 0.03, 0.008, 0.015, 0.006).rotation.z = -s * 0.62
    for (let j = 0; j < 5; j++)
      a.beam(
        root,
        [0, 0.16 + j * 0.05, 0.017 - j * 0.00063],
        [s * 0.01, 0.176 + j * 0.05, 0.015 - j * 0.00063],
        0.0018,
        amber,
        'rod',
      )
  }
  mesh('diamond', bronze, 0, 0.036, 0, 0.06, 0.11, 0.04)
  mesh('diamond', steel, 0, 0.037, 0.018, 0.057, 0.1, 0.041)
  for (const face of [1, -1]) {
    const rose = group(root, 0, 0.031, 0.053 * face)
    rose.rotation.y = face === 1 ? 0 : PI
    for (let j = 0; j < 3; j++) {
      const petal = group(rose)
      petal.rotation.z = (j * 2 * PI) / 3
      a.mesh(petal, 'band', bronze, 0, 0.014, 0, 0.014, 0.026, 0.024)
    }
    a.mesh(rose, 'ring', silver, 0, 0, 0.002, 0.034)
    a.mesh(rose, 'diamond', enamel, 0, 0, 0.01, 0.016, 0.021, 0.014)
    a.glow(rose, '#2ccfff', 0, 0, 0.021, 0.13, 0.55)
  }
  return root
}

export function vambrace(a, forearm, hand, side) {
  const length = hand.position.length()
  const base = group(forearm, 0, length - 0.094, 0)
  base.name = 'Braçadeira'
  const mesh = a.mesh.bind(a, base)
  mesh('rod', leather, 0, 0, 0, 0.064, 0.177, 0.064)
  for (const y of [-0.087, -0.071, 0.068, 0.086]) {
    const rim = y < 0 ? 0.079 : 0.068
    mesh('rod', bronze, 0, y, 0, rim, 0.009, rim)
    mesh('rod', steel, 0, y + 0.005, 0, rim + 0.001, 0.003, rim + 0.001)
  }
  // Curved lamellae around the forearm, with gold ribs and enamel insets.
  const plate = (a.g.lamella ??= new T.CylinderGeometry(0.065, 0.078, 0.14, 8, 1, true, -0.45, 0.9))
  for (let j = 0; j < 6; j++) {
    const panel = group(base)
    panel.rotation.y = (j * PI) / 3
    a.mesh(panel, plate, steel, 0, 0, 0)
    for (const s of [-1, 1]) {
      const edge = [s * 0.026, -0.013, 0.069]
      a.beam(panel, [0, -0.074, 0.079], edge, 0.003, bronze, 'rod')
      a.beam(panel, edge, [0, 0.074, 0.068], 0.003, bronze, 'rod')
      a.beam(panel, [s * 0.019, -0.013, 0.071], [0, 0.034, 0.069], 0.002, silver, 'rod')
    }
    a.mesh(panel, 'diamond', bronze, 0, -0.012, 0.073, 0.012, 0.026, 0.005)
    a.mesh(panel, 'diamond', side === 'l' ? amber : enamel, 0, -0.012, 0.077, 0.006, 0.014, 0.003)
  }
  for (const finger of ['index', 'ring']) {
    const joint = hand.getObjectByName(finger + '_01_' + side)
    a.mesh(joint, 'rod', bronze, 0, 0.017, 0, 0.012, 0.007, 0.012)
  }
}
