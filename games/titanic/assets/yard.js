import { support } from '@travessia/engine'
import { occluder, alloy, batchHalos } from '@travessia/engine/graphics'
import { handhold } from '../src/handholds.js'
import * as T from '@travessia/engine/three'
import { canvas, group, instance, hullGeometry } from '@travessia/engine/graphics'
import { random } from '@travessia/engine'
const up = new T.Vector3(0, 1, 0)
const hull = '#132135',
  ivory = '#efdebc',
  brass = '#c08a43',
  teak = '#82402a',
  iron = '#1a2230',
  gold = '!#ffd286'
export function yard() {
  const rng = random(43098)
  const materials = new Map()
  const block = new T.BoxGeometry(),
    rod = new T.CylinderGeometry(1, 1, 1, 16),
    orb = new T.SphereGeometry(1, 12, 9)
  const wood = canvas(256, (ctx, n) => {
    ctx.fillStyle = '#b57245'
    ctx.fillRect(0, 0, n, n)
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rng() > 0.5 ? '#ffc58026' : '#210b0833'
      ctx.fillRect(rng() * n, rng() * n, rng() * 120, 0.7)
    }
  })
  const flare = canvas(128, (ctx, n) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [p, c] of [
      [0, '#fff'],
      [0.1, '#ffffffab'],
      [0.28, '#ffffff4c'],
      [0.65, '#ffffff14'],
      [1, '#ffffff00'],
    ])
      gradient.addColorStop(p, c)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, n, n)
  })
  function mesh(parent, g, c, x, y, z, w = 1, h = w, d = w) {
    if (!materials.has(c))
      materials.set(
        c,
        c.startsWith('!')
          ? new T.MeshBasicMaterial({ color: c.slice(1) })
          : c === brass
            ? alloy(c)
            : new T.MeshPhongMaterial({
                color: c === teak ? '#ffdea9' : c,
                map: c === teak ? wood : null,
                shininess: 16,
                specular: 0x374559,
                side: T.FrontSide,
              }),
      )
    const m = new T.Mesh(g, materials.get(c))
    m.castShadow = m.receiveShadow = !m.material.isMeshBasicMaterial
    m.position.set(x, y, z)
    m.scale.set(w, h, d)
    parent.add(m)
    return m
  }
  const box = (p, ...a) => mesh(p, block, ...a)
  const cyl = (p, ...a) => mesh(p, rod, ...a)
  function line(parent, c, a, b, r) {
    const start = new T.Vector3(...a),
      delta = new T.Vector3(...b).sub(start)
    const o = cyl(parent, c, ...start.addScaledVector(delta, 0.5).toArray(), r, delta.length(), r)
    o.quaternion.setFromUnitVectors(up, delta.normalize())
    return o
  }
  function glow(parent, color, x, y, z, size, opacity = 0.65) {
    const m = new T.Sprite(
      new T.SpriteMaterial({
        map: flare,
        depthWrite: false,
        transparent: true,
        opacity,
        color,
        blending: T.AdditiveBlending,
      }),
    )
    m.position.set(x, y, z)
    m.scale.set(size, size, 1)
    parent.add(m)
    return m
  }
  function planks(p, c, l, b, bottom, top) {
    const section = mesh(p, hullGeometry(l, b, bottom, top), c, 0, 0, 0)
    // An open hull can be seen from both sides. Solid fittings are closed.
    section.material = section.material.clone()
    section.material.side = T.DoubleSide
  }
  // Paint the glass and bronze surround on a flat circular port in the hull.
  // It only spans a few pixels in the open sea. No hidden sphere hemispheres.
  const port = new T.CircleGeometry(1, 12)
  function glass(lit) {
    return new T.MeshBasicMaterial({
      map: canvas(64, (ctx, n) => {
        const disc = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
        disc.addColorStop(0, lit ? '#fff8cd' : '#47525b')
        disc.addColorStop(0.69, lit ? '#ffdf9a' : '#192533')
        disc.addColorStop(0.74, '#423220')
        disc.addColorStop(0.88, '#b48b55')
        disc.addColorStop(1, '#181524')
        ctx.fillStyle = disc
        ctx.fillRect(0, 0, n, n)
      }),
    })
  }
  function ship() {
    const open = glass(true),
      dark = glass(false)
    const p = new T.Group()
    planks(p, '#8a3527', 69, 8.5, -10, 0.2)
    planks(p, hull, 69, 8.5, 0.2, 9.25)
    // Inscribed in the continuous hull below the sheer. Overlap strips so a
    // cell straddling two segments still has a conservative depth bound.
    for (let x = -48; x <= 48; x += 16)
      for (const side of [-1, 1]) occluder(p, 21, 15, x, 2, side * 3.6)
    planks(p, brass, 69, 8.52, 9.25, 9.5)
    planks(p, ivory, 69, 8.5, 9.5, 10.45)
    for (const s of [-1, 1]) {
      for (let i = -63; i <= 63; i += 1.45) {
        const z = s * (8.5 * (1 - Math.pow(Math.abs(i) / 69, i < 0 ? 5 : 3.7) * 0.987) + 0.04)
        const lift = Math.pow(i / 69, 4) * 1.445
        for (const y of [4, 6.3, 8.45])
          if (rng() < 0.86) {
            const pane = new T.Mesh(port, rng() < 0.78 ? open : dark)
            pane.position.set(i, y + lift, z)
            pane.scale.setScalar(0.202)
            pane.rotation.y =
              (s < 0 ? Math.PI : 0) +
              s *
                Math.atan(
                  (8.5 * (i < 0 ? 5 : 3) * Math.pow(i / 69, i < 0 ? 4 : 2) * Math.sign(i)) / 69,
                )
            p.add(pane)
          }
        if (i % 3 < 1.45) box(p, iron, i, 10.8 + lift, z, 0.055, 0.94, 0.055)
      }
    }
    for (const [length, beam, y] of [
      [92, 12.8, 11.68],
      [85, 12, 14.1],
      [55, 8.9, 16.4],
    ]) {
      occluder(box(p, ivory, 0, y, 0, length, 2.45, beam), 0.99, 0.99)
      box(p, teak, 0, y + 1.26, 0, length + 0.7, 0.18, beam + 1)
      for (const s of [-1, 1]) {
        box(p, hull, 0, y, (beam / 2) * s, length + 0.05, 1.24, 0.1)
        for (let j = -length / 2 + 0.8; j < length / 2; j += 1.42) {
          box(p, rng() > 0.1 ? gold : iron, j, y, s * (beam / 2 + 0.09), 0.87, 1, 0.07)
          box(p, ivory, j - 0.64, y, s * (beam / 2 + 0.48), 0.09, 2.5, 0.09)
        }
        for (let j = -length / 2 + 2; j < length / 2; j += 8)
          glow(p, '#ff9138', j, y, s * (beam / 2 + 0.63), 7, 0.23)
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 15.9
      const funnel = group(p, x, 17, 0)
      funnel.rotation.z = 0.13
      cyl(funnel, '#d98534', 0, 4.3, 0, 2.06, 9.3, 1.8)
      cyl(funnel, iron, 0, 10.25, 0, 2.08, 3.3, 1.83)
      for (const y of [1, 4, 8.64, 11.9]) cyl(funnel, hull, 0, y, 0, 2.13, 0.11, 1.86)
      for (const s of [-1, 1]) {
        for (const delta of [-6, 6])
          line(p, iron, [x - 1.3, 26, s], [x + delta, 15.3, s * 6.2], 0.047)
        glow(p, '#ff892f', x, 17.9, 2.15 * s, 9, 0.33)
        for (const j of [-1, 1]) {
          const a = x + 3.7 * j
          mesh(p, orb, '#baa88f', a, 16, s * 6.39, 3.33, 0.62, 1.06)
          for (const k of [-2, 2]) line(p, ivory, [a + k, 15, s * 5], [a + k, 17.5, s * 6.5], 0.076)
        }
      }
    }
    // Brace both wings of the wheelhouse on the wider promenade deck.
    for (const side of [-1, 1])
      for (const x of [34.4, 39.6]) {
        const foot = support(x, side * 6.7, 0.17, 0.17, 15.13, 13.03)
        box(p, ivory, foot.x, foot.y, foot.z, foot.width, foot.height, foot.depth)
        line(p, iron, [x, 13.15, side * 6.65], [x, 15.1, side * 6], 0.065)
      }
    box(p, ivory, 37, 16.46, 0, 6, 2.67, 14)
    box(p, iron, 37, 16.75, 0, 6.14, 0.89, 14.12)
    for (let j = 0; j < 6; j++) box(p, gold, 34.5 + j, 16.76, 7.1, 0.73, 0.69, 0.06)
    for (const s of [-1, 1]) {
      const x = s * 49
      line(p, teak, [x, 10, 0], [x - 2, 33, 0], 0.16)
      line(p, iron, [x - 2, 33, 0], [s * 67, 11.5, 0], 0.042)
      line(p, iron, [x - 2, 33, 0], [s * 33, 16, 0], 0.035)
      line(p, teak, [x - 1, 25, -4], [x - 1, 25, 4], 0.095)
      glow(p, '#fff3c6', x - 2, 33, 0, 4)
      for (const j of [0, 1, 2]) {
        cyl(p, ivory, s * (50 + j * 3), 11.6, 0, 0.57, 2.55, 0.57)
        cyl(p, iron, s * (50 + j * 3), 13, 0, 0.72, 0.42, 0.72)
      }
    }
    for (const h of [32.9, 31.8, 30.7]) line(p, iron, [-51, h, 0], [47, h, 0], 0.022)
    batchHalos(p)
    instance(p)
    return p
  }
  function tender() {
    const p = new T.Group()
    planks(p, hull, 13, 3.35, -1.9, 2.8)
    box(p, ivory, 0, 4.45, 0, 12, 3.5, 5.95)
    box(p, teak, 0, 6.3, 0, 13, 0.33, 6.1)
    for (let j = -5; j < 6; j++)
      for (const s of [-1, 1]) box(p, gold, j, 4.8, 3 * s, 0.6, 1.15, 0.1)
    cyl(p, iron, -2, 8, 0, 1.2, 4, 1.2)
    cyl(p, brass, 4, 9, 0, 0.085, 8, 0.085)
    glow(p, '#50ffbd', 4, 13, 0, 12)
    cyl(p, '!#52ffc2', 4, 13, 0, 0.38, 0.6, 0.38)
    instance(p)
    return p
  }
  function launch() {
    const p = new T.Group(),
      deck = group(p)
    deck.rotation.y = Math.PI / 2
    planks(deck, teak, 3.3, 1.23, -0.6, 0.39)
    planks(deck, teak, 3.3, 1.23, 0.39, 0.43)
    for (const s of [-1, 1])
      for (let i = -11; i < 11; i++) {
        const at = (i, h) => [
          s * 1.21 * (1 - Math.pow(Math.abs(i / 11), i > 0 ? 5 : 3.7) * 0.987),
          h,
          i * 0.3,
        ]
        line(p, teak, at(i, 0.56), at(i + 1, 0.56), 0.17)
        line(p, brass, at(i, 0.73), at(i + 1, 0.73), 0.052)
      }
    for (let j = -6; j <= 6; j++) {
      const x = j * 0.17
      const z = 3.3 * (1 - Math.abs(x) / 1.17) ** (1 / 3.7)
      box(p, teak, x, 0.458, 0, 0.163, 0.043, z * 2)
    }
    for (const s of [-1, 1]) {
      cyl(p, iron, 0.26 * s, 0.69, -2.19, 0.04, 0.2, 0.04)
      cyl(p, brass, 0.26 * s, 0.795, -2.19, 0.077, 0.039, 0.077)
    }
    for (let j = 0; j < 4; j++) {
      const rope = mesh(
        p,
        new T.TorusGeometry(0.27 + j * 0.029, 0.018, 6, 30),
        '#cca679',
        0.21,
        0.5 + j * 0.018,
        -1.62,
      )
      rope.rotation.x = Math.PI / 2
    }
    const grip = new T.Vector3()
    for (let seat = 0; seat < 9; seat++)
      for (const side of ['l', 'r']) {
        const { x, y, z } = handhold(seat, side, grip)
        line(p, teak, [x - 0.055, y, z], [x + 0.055, y, z], 0.016)
        for (const s of [-1, 1])
          line(p, brass, [x + s * 0.052, 0.83, z], [x + s * 0.052, y, z], 0.009)
      }
    for (const z of [0.89, 1.56, 2.23]) {
      box(p, teak, 0, 0.77, z, z > 2 ? 1.65 : 1.97, 0.13, 0.37)
      for (const s of [-1, 1]) box(p, brass, s * (z > 2 ? 0.68 : 0.86), 0.85, z, 0.055, 0.02, 0.31)
    }
    const buoy = mesh(p, new T.TorusGeometry(0.27, 0.067, 10, 36), '#e65a25', 0, 0.57, 2.79)
    buoy.rotation.x = Math.PI / 2
    for (let i = 0; i < 4; i++) {
      const strap = mesh(p, new T.TorusGeometry(0.27, 0.071, 8, 8, 0.36), ivory, 0, 0, 0)
      buoy.add(strap)
      strap.rotation.z = (Math.PI * i) / 2
    }
    box(p, teak, 0, 0.85, -1, 2.31, 0.5, 0.25)
    box(p, brass, 0, 1.11, -1, 2.34, 0.032, 0.28)
    for (const s of [-1, 1]) {
      for (const [x, z] of [
        [1.08, -1],
        [0.91, -2],
        [0.42, -2.9],
      ])
        cyl(p, brass, x * s, 0.965, z, 0.031, 0.5, 0.031)
      line(p, brass, [s * 1.08, 1.2, -1], [s * 0.91, 1.2, -2], 0.036)
      line(p, brass, [s * 0.91, 1.2, -2], [s * 0.42, 1.2, -2.9], 0.036)
      cyl(p, iron, s * 0.94, 1.19, -1, 0.095, 0.18, 0.095)
      cyl(p, s < 0 ? '!#ff3217' : '!#4cffa2', s * 0.94, 1.31, -1, 0.08, 0.145, 0.08)
      glow(p, s < 0 ? '#ff3312' : '#20ffbb', s * 0.94, 1.31, -1, 0.65)
    }
    const wheel = group(p, 0, 0.91, -0.82)
    const ring = new T.TorusGeometry(0.36, 0.041, 10, 40)
    mesh(wheel, ring, teak, 0, 0, 0)
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      line(wheel, brass, [0, 0, 0], [Math.sin(a) * 0.41, Math.cos(a) * 0.41, 0], 0.021)
      line(
        wheel,
        teak,
        [Math.sin(a) * 0.39, Math.cos(a) * 0.39, 0],
        [Math.sin(a) * 0.51, Math.cos(a) * 0.51, 0],
        0.034,
      )
    }
    cyl(wheel, brass, 0, 0, 0, 0.085, 0.21, 0.085).rotation.x = Math.PI / 2
    const staticParts = group(p)
    for (const part of p.children.slice())
      if (part !== wheel && part !== staticParts) staticParts.add(part)
    instance(staticParts)
    return { boat: p, wheel }
  }
  return { ship, tender, launch, glow, flare }
}
