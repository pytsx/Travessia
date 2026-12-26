import * as T from '@travessia/engine/three'
import { group, PI } from './arte.js'

const gold = '@#e3aa53',
  bone = '#f0debe',
  black = '#181b25',
  bronze = '@#8c603f',
  flame = '!#ff671c',
  glow = '!#fff4aa'
const signs = [-1, 1]
const tau = PI * 2

// Joint transforms are sampled by Cast before it writes the shared instance buffers.
export function effigy(a, body, m) {
  const mesh = a.mesh.bind(a),
    beam = a.beam.bind(a)
  const rig = group(body)
  rig.name = m.kind
  const links = []
  const eye = (head, s, col) =>
    (mesh(head, 'small', col, s * 0.102, 0.023, 0.184, 0.057, 0.021, 0.029).rotation.z = s * 0.26)
  const mask = (head, metal, col) => {
    mesh(head, 'diamond', metal, 0, 0, 0, 0.265, 0.345, 0.23)
    for (const s of signs) {
      eye(head, s, col)
      beam(head, [0, 0.104, 0.19], [s * 0.235, 0.165, 0.04], 0.043, gold, 'spike')
      beam(head, [s * 0.13, -0.06, 0.08], [s * 0.085, -0.29, 0.18], 0.057, metal, 'spike')
    }
  }
  function plume(parent, x, y, z, length, width, rotation, colour) {
    const o = mesh(parent, 'diamond', colour, x, y, z, width, length, width * 0.42)
    o.rotation.z = rotation
    return o
  }
  let play
  switch (m.kind) {
    case 'Fome da Loba': {
      const chest = group(rig, 0, 0.72, 0),
        head = group(chest, 0, 0.32, 0.58)
      mesh(chest, 'ball', black, 0, 0, 0, 0.346, 0.39, 0.78)
      mesh(chest, 'ball', black, 0, 0.16, 0.38, 0.39, 0.48, 0.45)
      mesh(head, 'rock', black, 0, 0, 0, 0.32, 0.31, 0.35)
      mesh(head, 'ball', black, 0, -0.065, 0.32, 0.17, 0.124, 0.26)
      const jaw = group(head, 0, -0.15, 0.15)
      mesh(jaw, 'ball', black, 0, -0.025, 0.17, 0.159, 0.07, 0.215)
      mesh(jaw, 'ball', flame, 0, 0.03, 0.16, 0.136, 0.023, 0.18)
      for (const s of signs) {
        mesh(head, 'spike', black, s * 0.2, 0.31, 0, 0.116, 0.39, 0.1).rotation.z = -s * 0.34
        mesh(head, 'small', flame, s * 0.146, 0.046, 0.28, 0.086, 0.025, 0.043).rotation.z =
          s * 0.36
        beam(head, [s * 0.12, -0.115, 0.44], [s * 0.115, -0.286, 0.45], 0.039, bone, 'spike')
        for (let j = 0; j < 7; j++) {
          const z = 0.43 - j * 0.144
          beam(
            chest,
            [s * 0.21, 0.23, z],
            [s * 0.37, 0.8 - j * 0.061, z - 0.34],
            0.11,
            j % 3 ? black : bronze,
            'spike',
          )
          if (s === 1)
            mesh(chest, 'band', j % 2 ? bronze : flame, 0, 0, z, 0.34, 0.394, 0.25).rotation.y =
              0.08 * j
        }
        for (const z of [-0.47, 0.43]) {
          const leg = group(chest, s * 0.237, 0, z)
          links.push(leg)
          mesh(leg, 'ball', black, 0, -0.14, 0, 0.147, 0.31, 0.18)
          beam(leg, [0, -0.29, 0], [0, -0.62, 0.04], 0.085, bronze)
          mesh(leg, 'rock', black, 0, -0.64, 0.107, 0.124, 0.095, 0.177)
        }
      }
      const tail = group(chest, 0, 0, -0.56)
      beam(tail, [0, 0, 0], [0, 0.34, -0.88], 0.167, black, 'spike')
      play = (t, k, hit, step) => {
        chest.position.y = 0.72 - 0.23 * k + Math.abs(step) * 0.12
        head.rotation.x = 0.47 * k - 0.38 * hit
        jaw.rotation.x = 0.1 + 0.52 * k + 0.3 * hit
        tail.rotation.y = 0.49 * Math.sin(t * 4)
        links.forEach((leg, j) => (leg.rotation.x = step * (j === 0 || j === 3 ? 1 : -1)))
      }
      break
    }
    case 'Remo de Caronte': {
      const hull = group(rig, 0, 0.46, 0),
        oar = group(hull, 0, 0.44, 0.38)
      mesh(hull, 'rock', '#392321', 0, -0.11, 0, 0.55, 0.24, 1.02)
      for (const s of signs) {
        beam(hull, [s * 0.38, -0.08, -0.78], [0, 0.155, 0.98], 0.073, bronze)
        beam(hull, [s * 0.38, -0.11, -0.8], [s * 0.54, 0.26, -0.96], 0.063, gold, 'spike')
        mesh(hull, 'band', '!#72f6ff', 0, -0.24, s * 0.16, 0.61, 1, 0.36).rotation.x = PI / 2
      }
      mesh(hull, 'spike', '#243e56', 0, 0.45, 0, 0.44, 1.34, 0.36)
      const hood = group(hull, 0, 1, 0)
      mesh(hood, 'ball', '#243e56', 0, 0.02, -0.09, 0.31, 0.386, 0.28)
      mask(hood, black, '!#72f6ff')
      mesh(oar, 'rod', bronze, 0, 0, 0, 0.046, 2.6, 0.046)
      mesh(oar, 'diamond', gold, 0, -1.26, 0, 0.18, 0.48, 0.058)
      mesh(oar, 'ring', '!#72f6ff', 0, 1.31, 0, 0.159)
      for (const s of signs) {
        mesh(oar, 'rock', bone, 0, s * 0.34, 0, 0.1, 0.128, 0.1)
        beam(oar, [0, s * 0.34, 0], [0, s * 0.25, -0.42], 0.106, '#243e56')
      }
      play = (t, k, hit) => {
        hull.position.y = 0.46 + 0.072 * Math.sin(t * 2)
        hull.rotation.z = 0.09 * Math.sin(t * 1.6)
        oar.rotation.z = 1.06 + 0.67 * k - 0.62 * hit
        oar.rotation.y = 0.3 + 0.64 * Math.sin(t * 2) - hit
      }
      break
    }
    case 'Minos': {
      const judge = group(rig, 0, 1.41, 0)
      mesh(judge, 'limb', '#741929', 0, -0.49, 0, 0.37, 1, 0.34)
      mask(judge, gold, flame)
      for (const s of signs) {
        beam(judge, [s * 0.15, 0.13, 0], [s * 0.42, 0.56, -0.15], 0.106, bronze, 'spike')
        mesh(judge, 'rock', gold, s * 0.34, -0.32, 0, 0.233, 0.18, 0.24)
        beam(judge, [s * 0.34, -0.32, 0], [s * 0.57, -0.73, 0.29], 0.11, bronze)
      }
      for (let j = 0; j < 44; j++) {
        const q = j / 44
        links.push(
          mesh(
            rig,
            'small',
            j % 5 ? bronze : gold,
            0,
            0,
            0,
            0.17 - 0.08 * q,
            0.14 - 0.055 * q,
            0.184 - 0.073 * q,
          ),
        )
      }
      play = (t, k, hit) => {
        judge.rotation.y = Math.sin(t) * 0.27
        judge.position.y = 1.41 + 0.12 * k
        links.forEach((link, j) => {
          const u = j / 44,
            w = u * tau * (1 + m.phase * 0.64) + t * 0.93 + hit * 2
          const r = (0.74 - 0.32 * u + 0.48 * hit * u) * Math.min(1, 8 * (1 - u))
          link.position.set(Math.sin(w) * r, 0.14 + u * (0.91 + 0.31 * k), Math.cos(w) * r)
          link.rotation.y = w
        })
      }
      break
    }
    case 'Peso da Soberba': {
      const block = group(rig, 0, 1, 0)
      mesh(block, 'rock', '#595667', 0, 0, 0, 0.56, 0.5, 0.44)
      const slab = mesh(block, 'rock', '#605863', 0, 0.64, -0.07, 1.02, 0.45, 0.57)
      for (let j = -3; j <= 3; j++) plume(block, j * 0.18, 0.62, 0.46, 0.15, 0.026, 0.12, glow)
      for (const s of signs) {
        const foot = group(rig, s * 0.315, 0.62, 0)
        links.push(foot)
        mesh(foot, 'rock', '#49444c', 0, -0.23, 0, 0.26, 0.43, 0.253)
        mesh(foot, 'rock', bronze, 0, -0.49, 0.07, 0.31, 0.17, 0.35)
        mesh(block, 'diamond', glow, s * 0.115, 0, 0.411, 0.084, 0.034, 0.04)
        beam(block, [s * 0.35, 0, 0], [s * 0.7, -0.1, 0.21], 0.2, bronze)
        mesh(block, 'rock', '#595667', s * 0.71, 0.14, 0.22, 0.235, 0.36, 0.269)
      }
      play = (t, k, hit, step) => {
        block.position.y = 0.97 + 0.3 * k - 0.21 * hit + 0.08 * Math.abs(step)
        slab.rotation.z = step * 0.14
        links.forEach((leg, i) => (leg.rotation.x = step * (i ? 1 : -1)))
      }
      break
    }
    case 'Dragão do Lete': {
      const wyrm = group(rig, 0, 0.95, 0),
        head = group(wyrm, 0, 0.32, 0.53)
      const jaw = group(head, 0, -0.14, 0.09)
      mesh(jaw, 'rock', bronze, 0, -0.08, 0.16, 0.159, 0.056, 0.22)
      mesh(jaw, 'ball', '!#7efd70', 0, -0.035, 0.19, 0.128, 0.018, 0.156)
      beam(wyrm, [0, 0, 0.19], [0, 0.34, 0.53], 0.235, '@#326658')
      for (let j = 0; j < 6; j++)
        plume(wyrm, 0, 0.08 - 0.072 * j, 0.46 - 0.022 * j, 0.123, 0.195 - j * 0.012, PI / 2, bronze)
      mesh(wyrm, 'ball', '@#326658', 0, -0.08, -0.08, 0.32, 0.46, 0.62)
      mask(head, '@#326658', '!#98ff92')
      mesh(head, 'rock', '@#326658', 0, -0.11, 0.2, 0.17, 0.086, 0.234)
      for (const s of signs) {
        beam(head, [s * 0.135, 0.13, -0.02], [s * 0.28, 0.44, -0.29], 0.08, bone, 'spike')
        const wing = group(wyrm, s * 0.234, 0.04, -0.13)
        links.push(wing)
        for (let j = 0; j < 3; j++) {
          beam(
            head,
            [s * 0.122, -0.129, 0.34 - j * 0.065],
            [s * 0.124, -0.244 + j * 0.023, 0.36 - j * 0.07],
            0.024,
            bone,
            'spike',
          )
          beam(
            head,
            [s * 0.14, 0.09 - j * 0.055, 0],
            [s * (0.46 - j * 0.04), 0.24 - j * 0.152, -0.26],
            0.069,
            bronze,
            'spike',
          )
        }
        const knuckle = [s * 0.66, 0.73, 0.02]
        beam(wing, [0, 0, 0], knuckle, 0.057, bronze)
        beam(wing, knuckle, [s * 0.76, 0.94, 0], 0.065, bone, 'spike')
        // Fold a scalloped membrane over the four finger bones.
        const vertices = []
        let last = [0, -0.12, -0.16]
        for (let j = 0; j < 4; j++) {
          const tip = [s * (0.36 + j * 0.395), -0.51 + 0.16 * j + 0.045 * j * j, -0.48 + 0.09 * j]
          const fold = [(last[0] + tip[0]) / 2, (last[1] + tip[1]) / 2 + 0.21, -0.36 + 0.11 * j]
          vertices.push(...knuckle, ...last, ...fold, ...knuckle, ...fold, ...tip)
          beam(wing, knuckle, tip, 0.045, bronze, 'spike')
          last = tip
        }
        const skin = new T.BufferGeometry()
        skin.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
        skin.computeVertexNormals()
        mesh(
          wing,
          skin,
          new T.MeshPhongMaterial({
            color: 0x206c57,
            emissive: 0x06281e,
            side: T.DoubleSide,
            flatShading: true,
          }),
          0,
          0,
          0,
        )
        beam(wyrm, [s * 0.14, -0.13, 0.14], [s * 0.32, -0.51, 0.35], 0.088, gold, 'spike')
      }
      for (let j = 0; j < 11; j++)
        links.push(mesh(wyrm, 'ball', '@#326658', 0, 0, 0, 0.19 - j * 0.013))
      play = (t, k, hit) => {
        wyrm.position.y = 0.95 + 0.11 * Math.sin(t * 3)
        head.rotation.x = 0.4 * hit - 0.23 * k
        jaw.rotation.x = 0.12 + 0.66 * k + 0.19 * hit
        links.forEach((o, i) => {
          if (i < 2) o.rotation.z = (i ? 1 : -1) * (0.24 * Math.sin(t * 4) + k * 0.16)
          else o.position.set(0.047 * i * Math.sin(t * 3 - i * 0.5), -0.065 * i, -0.33 - i * 0.093)
        })
      }
      break
    }
    case 'Véu do Indizível': {
      const rose = group(rig, 0, 1.13, 0)
      mask(rose, bone, gold)
      for (let j = 0; j < 3; j++) {
        const wheel = group(rose)
        links.push(wheel)
        const r = 0.4 + j * 0.25
        mesh(wheel, 'ring', j === 1 ? gold : glow, 0, 0, 0, r)
        for (let i = 0; i < 12; i++) {
          const w = (i * tau) / 12
          plume(
            wheel,
            r * Math.sin(w),
            r * Math.cos(w),
            0,
            0.145 + j * 0.066,
            0.068,
            -w,
            j % 2 ? gold : bone,
          )
        }
      }
      play = (t, k, hit) => {
        rose.position.y = 1.13 + 0.076 * Math.sin(t * 1.6)
        links.forEach((o, j) => {
          o.rotation.z = t * (j % 2 ? -0.56 : 0.41) + j + hit
          o.rotation.y = (1 - k) * Math.sin(t + j) * (0.35 + j * 0.33)
          o.scale.setScalar(0.89 + 0.06 * m.phase - 0.23 * k)
        })
      }
    }
  }
  let load = 0,
    last = 0
  return (t, swing, step) => {
    load += ((m.duel.cast ? 1 : 0) - load) * (1 - Math.exp(-10 * Math.max(0, t - last)))
    last = t
    play(t, load, m.duel.run ? 1 : swing, step)
    rig.rotation.x = m.hp <= 0 ? 1.46 * (1 - Math.min(1, m.fall)) : 0
  }
}
