import { outfit } from './corpo.js'
import anatomy from '../assets/anatomia.json'
import * as T from '@travessia/engine/three'
import { group, PI } from './arte.js'
import { ground, clamp } from './mundo.js'

const gilded = '@#e3aa53',
  iron = '@#566275',
  leather = '#38251f',
  ink = '#181b25'
function sword(a, p, hero = false) {
  const root = group(p)
  const mesh = a.mesh.bind(a, root)
  mesh('rod', leather, 0, -0.134, 0, 0.03, 0.28, 0.03)
  mesh('diamond', gilded, 0, -0.288, 0, 0.057, 0.078, 0.053)
  for (let i = 0; i < 6; i++) mesh('rod', gilded, 0, -0.033 - i * 0.04, 0, 0.032, 0.007, 0.032)
  for (const s of [-1, 1]) {
    a.beam(root, [0, 0, 0], [0.173 * s, 0.042, 0], 0.027, gilded)
    a.beam(root, [0.155 * s, 0.034, 0], [0.234 * s, 0.116, 0], 0.024, gilded, 'spike')
    mesh('diamond', gilded, s * 0.145, 0.042, 0, 0.029, 0.049, 0.032)
    a.panel(
      root,
      [
        [0, 0.024, 0.019],
        [0.056 * s, 0.08, 0],
        [0.037 * s, 0.81, 0],
        [0, 1.07, 0],
      ],
      s === 1 ? '@#e0ecf1' : '@#849aab',
    )
    a.panel(
      root,
      [
        [0.056 * s, 0.08, 0],
        [0.048 * s, 0.14, 0.006],
        [0.03 * s, 0.8, 0.005],
        [0, 1.07, 0],
        [0.037 * s, 0.81, 0],
      ],
      '!#e7faff',
    )
    a.panel(
      root,
      [
        [0, 0.016, -0.02],
        [0.056 * s, 0.08, 0],
        [0.037 * s, 0.81, 0],
        [0, 1.07, 0],
      ],
      iron,
    )
  }
  mesh('diamond', gilded, 0, 0.023, 0.012, 0.081, 0.115, 0.036)
  mesh('diamond', '!#f96824', 0, 0.025, 0.05, 0.03, 0.044, 0.018)
  if (hero) {
    a.glow(root, '#ff792a', 0, 0.03, 0.064, 0.26)
    for (let j = 0; j < 6; j++)
      mesh(
        'box',
        '!#f6c778',
        0,
        0.168 + j * 0.055,
        0.018 - j * 0.0008,
        0.015,
        0.015,
        0.002,
      ).rotation.z = PI * 0.25
    mesh('box', gilded, 0, 0.31, 0.015, 0.004, 0.49, 0.004)
  }
  return root
}
export function hands(a, scene) {
  const right = group(scene),
    left = group(scene),
    blade = sword(a, right, true)
  const mesh = a.mesh.bind(a)
  for (const s of [1, -1]) {
    const h = s === 1 ? right : left
    const arm = group(h, 0, -0.15, 0)
    arm.rotation.x = -0.98
    arm.rotation.z = 0.33 * s
    mesh(arm, 'limb', '#61221c', 0, -0.35, 0, 0.104, 0.4, 0.1)
    mesh(arm, 'limb', iron, 0, -0.16, 0, 0.092, 0.25, 0.085)
    for (const y of [-0.054, -0.226, -0.289])
      mesh(arm, 'rod', gilded, 0, y, 0, y > -0.07 ? 0.068 : 0.091, 0.016, y > -0.07 ? 0.068 : 0.091)
    mesh(arm, 'diamond', gilded, 0, -0.18, 0.07, 0.035, 0.096, 0.014)
    mesh(h, 'ball', leather, 0, -0.096, -0.004, 0.064, 0.092, 0.045)
    mesh(h, 'ball', iron, 0, -0.104, 0.024, 0.061, 0.069, 0.031)
    mesh(h, 'diamond', gilded, 0, -0.104, 0.053, 0.034, 0.054, 0.007)
    for (let n = -1; n < 2; n++)
      mesh(h, 'limb', gilded, n * 0.021, -0.092, 0.051, 0.003, 0.094, 0.003).rotation.z = -n * 0.16
    for (let j = 0; j < 4; j++) {
      const x = s === 1 ? -0.019 : (j - 1.48) * 0.031
      const finger = group(h, x, s === 1 ? -0.053 - j * 0.032 : -0.054 + Math.sin(j) * 0.008, 0.029)
      finger.rotation.z = s === 1 ? -1.51 : (1.55 - j) * 0.28
      finger.rotation.x = s === 1 ? 0.05 : -0.5
      mesh(finger, 'ball', leather, 0, 0.019, 0, 0.018, 0.039, 0.02)
      mesh(finger, 'ball', iron, 0, 0.03, 0.007, 0.017, 0.029, 0.018)
      mesh(finger, 'rod', gilded, 0, 0.031, 0.007, 0.018, 0.004, 0.018)
      mesh(finger, 'ball', iron, 0, 0.073, -0.007, 0.014, 0.026, 0.015).rotation.x = -0.58
      mesh(finger, 'limb', leather, 0, 0.066, -0.008, 0.015, 0.056, 0.016).rotation.x = -0.62
      mesh(finger, 'rod', gilded, 0, 0.05, 0, 0.016, 0.006, 0.017).rotation.x = -0.62
    }
    mesh(h, 'ball', leather, s * 0.05, -0.061, 0.036, 0.027, 0.063, 0.024).rotation.z = -s * 0.6
  }
  const orb = group(left, 0, 0.108, -0.035)
  mesh(orb, 'diamond', '!#ffbf5e', 0, 0, 0, 0.032, 0.052, 0.032)
  for (let i = 0; i < 2; i++)
    mesh(orb, 'ring', '!#ffc071', 0, 0, 0, 0.074 + i * 0.019).rotation.x = i * 1.41
  a.glow(orb, '#ff5c19', 0, 0, 0, 0.5, 0.9)
  return (p, t) => {
    const bob = Math.sin(p.cycle) * Math.min(0.017, p.moving * 0.004),
      cast = Math.max(0, Math.sin(Math.max(0, p.cast) * 7))
    const swing = p.swing > 0 ? Math.sin(((0.39 - p.swing) * PI) / 0.39) : 0,
      s = p.combo === 1 ? -1 : 1
    right.position.set(
      0.352 - swing * 0.49 - (p.shield ? 0.35 : 0),
      -0.239 + bob - swing * 0.032 + (p.shield ? 0.1 : 0),
      -0.59 - swing * 0.16,
    )
    right.rotation.set(
      -0.82 - swing * 0.63,
      0.15,
      -0.27 + Math.sin(t * 1.7) * 0.02 + swing * 1.14 * s + (p.shield ? 1.63 : 0),
    )
    blade.rotation.y = -0.2
    left.position.set(
      -0.344 + cast * 0.13,
      -0.208 - bob + cast * 0.1 + Math.sin(t * 2) * 0.005,
      -0.548 - cast * 0.22,
    )
    left.rotation.set(-0.3 - cast * 0.81, 0.18, -0.22)
    orb.rotation.set(t * 1.4, t * 0.97, t * 0.5)
    orb.scale.setScalar((p.mana < 12 ? 0.42 : 1) + cast * 0.62)
  }
}
function beast(a, root, m) {
  const coat = m.kind === 'leão' ? '#8e4625' : m.kind === 'loba' ? '#525466' : '#83573b'
  const mesh = a.mesh.bind(a),
    legs = []
  const body = group(root, 0, 0.78, 0)
  mesh(body, 'ball', coat, 0, 0, 0, 0.39, 0.448, 0.81)
  mesh(body, 'ball', coat, 0, 0.13, 0.47, 0.44, 0.51, 0.52)
  const head = group(body, 0, 0.35, 0.82)
  mesh(head, 'ball', coat, 0, 0, 0, 0.34, 0.33, 0.36)
  if (m.kind === 'leão')
    for (let j = 0; j < 14; j++) {
      const t = (j * PI) / 7
      mesh(
        head,
        'rock',
        '#46201b',
        Math.sin(t) * 0.33,
        Math.cos(t) * 0.37,
        -0.16,
        0.19,
        0.27,
        0.19,
      ).rotation.z = -t
    }
  mesh(head, 'ball', coat, 0, -0.09, 0.284, 0.204, 0.15, 0.248)
  mesh(head, 'ball', ink, 0, -0.066, 0.478, 0.109, 0.073, 0.072)
  const jaw = mesh(head, 'ball', '#301c1b', 0, -0.236, 0.252, 0.167, 0.076, 0.224)
  for (const s of [-1, 1]) {
    mesh(head, 'spike', coat, s * 0.19, 0.31, 0, 0.136, 0.33, 0.117).rotation.z = -s * 0.3
    mesh(head, 'small', '!#ff8429', s * 0.154, 0.045, 0.287, 0.073, 0.042, 0.036).rotation.z =
      s * 0.23
    a.glow(head, '#ff4817', s * 0.154, 0.045, 0.344, 0.51)
    mesh(head, 'spike', '#fff0c8', s * 0.137, -0.225, 0.367, 0.037, 0.17, 0.03).rotation.x = PI
    for (const z of [-0.48, 0.51]) {
      const leg = group(body, 0.228 * s, -0.02, z)
      mesh(leg, 'ball', coat, 0, -0.114, 0, 0.17, 0.28, 0.19)
      a.beam(leg, [0, -0.26, 0], [0, -0.7, 0.06], 0.117, ink)
      mesh(leg, 'ball', ink, 0, -0.69, 0.113, 0.13, 0.094, 0.186)
      legs.push(leg)
    }
    if (m.kind === 'onça')
      for (let j = 0; j < 12; j++)
        mesh(
          body,
          'small',
          ink,
          0.36 * s,
          Math.sin(j * 2) * 0.14,
          (j - 5) * 0.083,
          0.026,
          0.045,
          0.048,
        )
  }
  const tail = group(body, 0, 0.02, -0.63)
  a.beam(tail, [0, 0, 0], [0, 0.32, -0.94], 0.077, coat)
  return (t, swing, step) => {
    legs.forEach((l, j) => (l.rotation.x = step * (j === 0 || j === 3 ? 1 : -1)))
    tail.rotation.y = Math.sin(t * 3) * 0.5
    head.rotation.x = Math.sin(t * 2) * 0.08 + swing * 0.5
    jaw.position.y = -0.25 - swing * 0.13
    body.position.y = 0.8 + Math.abs(step) * 0.08 + (m.wind > 0 ? -0.15 : 0)
    body.position.z = swing * 0.4
  }
}
function face(a, head, id, robe, trim) {
  const mesh = a.mesh.bind(a)
  head.position.y += 0.057
  head.scale.set(1.08, 0.92, 0.94)
  const hair = ['#33221c', '#673918', '#a59482', '#311b18', '#dbccab'][id]
  mesh(head, 'ball', hair, 0, 0.011, -0.04, 0.129, 0.168, 0.121)
  mesh(head, 'ball', '#31191a', 0, -0.058, 0.078, 0.048, 0.031, 0.036)
  // Draped hood, with a recessed lining and a raised hem around the opening.
  const rim = [],
    pos = [],
    tri = []
  for (let i = 0; i <= 48; i++) {
    const t = (i * 2 * PI) / 48,
      x = Math.sin(t),
      y = Math.cos(t)
    const arch = 0.129 + 0.014 * y + 0.012 * Math.abs(x)
    for (let j = 0; j <= 12; j++) {
      const q = j / 12,
        fold = Math.sin(12 * t + q * 2) * 0.004
      const r = Math.sin(q * PI) * 0.045 + fold - q * q * 0.117
      const v = new T.Vector3(
        x * (arch + r),
        y * (0.19 + r) + 0.01 - q * 0.04,
        0.084 + 0.037 * y - q * 0.31 + fold,
      )
      if (!j) rim.push(v)
      pos.push(...v.toArray())
      const k = i * 13 + j
      if (i && j) tri.push(k - 14, k - 1, k, k - 14, k, k - 13)
    }
  }
  const hood = new T.BufferGeometry()
  hood.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  hood.setIndex(tri)
  hood.computeVertexNormals()
  const fabric = a.mat(robe).clone()
  fabric.side = T.DoubleSide
  hood.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      pos.flatMap((v, i) => (i % 3 === 0 ? [v * 2 + 0.5, pos[i + 1] * 2 + 0.5] : [])),
      2,
    ),
  )
  mesh(head, hood, fabric, 0, 0, 0)
  const path = new T.CatmullRomCurve3(rim.slice(0, -1), true)
  mesh(head, new T.TubeGeometry(path, 72, 0.012, 8, true), robe, 0, 0, 0)
  mesh(head, new T.TubeGeometry(path, 72, 0.0026, 5, true), trim, 0, 0, 0.011)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const u = i / 6
      mesh(
        head,
        'ball',
        hair,
        side * (0.11 - 0.084 * u * u),
        0.022 + u * 0.119,
        0.051 + 0.041 * u,
        0.025,
        0.052,
        0.029,
      ).rotation.z = side * (u + 0.12)
      if (id === 0 || id === 4)
        mesh(
          head,
          'ball',
          trim,
          side * (0.125 - 0.087 * u * u),
          0.041 + u * 0.106,
          0.083 + 0.03 * u,
          0.009,
          0.027,
          0.006,
        ).rotation.z = side * (u + 0.55 + (i % 2) * 0.7)
    }
  }
  const geo = new T.BufferGeometry()
  const coords = new T.Float32BufferAttribute(
    anatomy.points.flatMap(([x, y, z]) => [x * 0.016, y * 0.016, z * 0.017]),
    3,
  )
  geo.setAttribute('position', coords)
  geo.setAttribute('uv', new T.Float32BufferAttribute(anatomy.uv[id].flat(), 2))
  const inner = new Set([
    78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
  ])
  const tris = []
  for (let i = 0; i < anatomy.indices.length; i += 3) {
    const f = anatomy.indices.slice(i, i + 3)
    if (!f.every((k) => inner.has(k))) tris.push(...f)
  }
  geo.setIndex(tris)
  geo.computeVertexNormals()
  const skin = new T.MeshPhongMaterial({
    map: a.tex.cast[id],
    color: new T.Color(1.28, 1.24, 1.23),
    shininess: 18,
    specular: 0x171310,
  })
  mesh(head, geo, skin, 0, 0.006, 0.054)
  // Close the relaxed mouth and give the upper eyelids room to blink.
  for (const [upper, lower] of [
    [191, 95],
    [80, 88],
    [81, 178],
    [82, 87],
    [13, 14],
    [312, 317],
    [311, 402],
    [310, 318],
    [415, 324],
  ]) {
    coords.setY(lower, coords.getY(upper) - 0.0005)
  }
  const glints = [-1, 1].map((s) =>
    mesh(head, 'ball', '!#fcdfb6', s * 0.051 - 0.002, 0.049, 0.121, 0.0015),
  )
  const original = coords.array.slice()
  const lids = [
    [161, 163],
    [160, 144],
    [159, 145],
    [158, 153],
    [157, 154],
    [173, 155],
    [388, 390],
    [387, 373],
    [386, 374],
    [385, 380],
    [384, 381],
    [398, 382],
  ]
  const jaw = anatomy.points
    .map(([x, y], i) => [i, clamp((-y - 4.02) * 2, 0, 1) * (0.54 + 0.46 * Math.exp(-x * x * 0.25))])
    .filter(([, w]) => w)
  let last = 0,
    blink = 0
  return (t, amount) => {
    const close = clamp(1 - Math.abs(((t + id * 0.7) % 4.2) - 2.4) * 10, 0, 1)
    if (last === amount && blink === close) return
    last = amount
    blink = close
    for (const light of glints) light.visible = close < 0.35
    for (const [i, w] of jaw) coords.setY(i, original[i * 3 + 1] - 0.014 * w * amount)
    for (const [i, j] of lids)
      coords.setY(i, T.MathUtils.lerp(original[i * 3 + 1], original[j * 3 + 1], close))
    coords.needsUpdate = true
    geo.computeVertexNormals()
  }
}
function humanoid(a, root, m, region) {
  const player = m.kind === 'player',
    enemy = m.kind !== 'friend' && !player,
    id = enemy ? 5 : m.face
  const robe = player
    ? '#a12227'
    : ['#243e56', '#f0debe', '#482c26', '#741929', '#f0e7d4', m.ranged ? '#4b2035' : '#302b40'][id]
  const trim = enemy ? '@#8c603f' : gilded
  const { head, back, bones, run } = outfit(a, root, m, id, robe, trim, region)
  const mesh = a.mesh.bind(a)
  if (!enemy && !player && !m.still) {
    const staff = group(back, 0.025, -0.411, -0.139)
    staff.rotation.z = 0.459
    mesh(staff, 'rod', leather, 0, 0, 0, 0.021, 1.58, 0.021)
    for (const y of [0.626, 0.67, 0.758, -0.775])
      mesh(staff, 'rod', gilded, 0, y, 0, 0.027, 0.025, 0.027)
    mesh(staff, 'diamond', '!#ffe8ad', 0, 0.83, 0, 0.038, 0.094, 0.038)
    a.glow(staff, '#ffb640', 0, 0.847, 0.013, 0.41)
  }
  const faceRoot = group(head, 0, -0.057, 0)
  const animateFace = enemy ? null : face(a, faceRoot, id, robe, trim)
  head.scale.setScalar(enemy ? 0.79 : 0.734)
  if (enemy) {
    mesh(head, 'ball', iron, 0, 0, -0.01, 0.145, 0.185, 0.156)
    mesh(head, 'diamond', trim, 0, 0, 0.153, 0.04, 0.157, 0.052)
    for (const s of [-1, 1]) {
      mesh(head, 'ball', '!#ff742b', s * 0.058, 0.021, 0.146, 0.046, 0.012, 0.016).rotation.z =
        s * 0.34
      mesh(head, 'diamond', trim, s * 0.064, 0.065, 0.128, 0.099, 0.042, 0.043).rotation.z = s * 0.34
      mesh(head, 'diamond', iron, s * 0.066, -0.07, 0.11, 0.078, 0.127, 0.051).rotation.z = -s * 0.28
      a.beam(head, [0.092 * s, 0.078, 0], [s * 0.273, 0.391, -0.145], 0.075, trim, 'spike')
    }
    if (!m.ranged) {
      const blade = sword(a, bones.hand_r)
      blade.position.set(0.022, 0.087, 0.107)
      blade.rotation.x = PI / 2
      blade.scale.setScalar(0.88)
    }
  }
  if (player) {
    const blade = sword(a, bones.hand_r, true)
    blade.name = 'Espada do peregrino'
    blade.position.set(0.022, 0.087, 0.107)
    blade.rotation.x = PI / 2
    blade.scale.setScalar(0.88)
    const ember = group(bones.hand_l, 0, 0.05, 0.095)
    ember.name = 'Chama'
    mesh(ember, 'diamond', '!#ffbf5e', 0, 0, 0, 0.032, 0.052, 0.032)
    a.glow(ember, '#ff5c19', 0, 0, 0, 0.36)
    head.name = 'Capuz'
    back.name = 'Manto'
  }
  if ((!enemy && !player) || m.boss)
    mesh(head, 'ring', enemy ? '!#ff6825' : '!#f7cd6e', 0, 0.085, -0.185, m.boss ? 0.375 : 0.263)
  if (m.boss)
    for (const s of [-1, 1])
      for (let j = 0; j < 8; j++)
        a.beam(
          back,
          [s * 0.23, -0.025, 0],
          [s * (0.7 + j * 0.106), 0.84 - j * 0.196, -0.62],
          0.1,
          j % 2 ? iron : trim,
          'spike',
        )
  const cloth = new T.PlaneGeometry(1, 1, 24, 14)
  const verts = cloth.attributes.position
  const mat = a.mat(robe).clone()
  mat.side = T.DoubleSide
  mesh(back, cloth, mat, 0, 0, 0)
  let last = 0,
    flow = 0
  return (t, swing, step, jaw, talking) => {
    const dt = Math.min(0.12, t - last)
    last = t
    run(dt, talking)
    animateFace?.(t, jaw)
    flow = T.MathUtils.lerp(flow, Math.min(m.moving, 4), 1 - Math.exp(-dt * 6))
    const length = enemy ? 0.82 : 1.16
    for (let n = 0; n < verts.count; n++) {
      const x = (n % 25) / 12 - 1,
        u = Math.floor(n / 25) / 14
      const wave = Math.cos(x * 16 + u * 1.5 + Math.sin(t * 2 - u * 4) * u) * (0.019 + u * 0.013)
      verts.setXYZ(
        n,
        x * (0.21 + 0.19 * u) + u * u * Math.sin(t * 2.3) * 0.026,
        -u * length + 0.042 * x * x * u,
        0.09 * x * x -
          0.025 -
          wave -
          0.135 * u -
          u * u * (0.1 + flow * 0.085 + Math.sin(t * 2.4 - u * 4) * 0.037),
      )
    }
    verts.needsUpdate = true
    cloth.computeVertexNormals()
  }
}
export function model(scene, a, m, i) {
  const root = group(scene),
    body = group(root)
  const size = m.boss ? 2.03 : m.kind === 'leão' ? 1.24 : 1
  body.scale.setScalar(size)
  const animate = m.beast ? beast(a, body, m) : humanoid(a, body, m, i)
  const shadow = a.mesh(
    root,
    new T.PlaneGeometry(2.25, 2.25),
    new T.MeshBasicMaterial({
      color: 0x040208,
      map: a.tex.light,
      transparent: true,
      opacity: 0.89,
      depthWrite: false,
    }),
    0,
    0.045,
    0,
    size,
  )
  shadow.rotation.x = -PI / 2 + (i.i === 4 ? 0.22 : 0)
  const signal = a.glow(root, '#ff4617', 0, (m.beast ? 1.13 : 1.56) * size, 0.1, 2.7 * size)
  const frost = a.glow(root, '#60cdff', 0, size, 0, 3.5 * size)
  const attachments = [],
    parts = []
  if (m.kind === 'player') {
    root.name = 'Peregrino'
    root.traverse((o) => {
      if (['Chama', 'Broche', 'Braçadeira', 'Capuz', 'Manto', 'Espada do peregrino'].includes(o.name))
        attachments.push(o)
      if (o.isSkinnedMesh) parts.push(o.geometry)
    })
  }
  return (t, speaking, talking, full = true) => {
    for (const o of attachments) o.visible = full
    for (const geo of parts) geo.setDrawRange(0, full ? Infinity : geo.userData.lower)
    if (m.hp <= 0 && m.fall <= 0) {
      root.visible = false
      return
    }
    root.position.set(m.x, ground(i, m.x, m.z), m.z)
    const heading =
      m.kind === 'player'
        ? m.yaw +
          (m.travel != null && m.moving > 0.1 && m.swing <= 0 && m.cast <= 0 && !m.shield
            ? 0.38 * Math.sin(m.travel - m.yaw)
            : 0)
        : m.moving > 0.1 && !m.beast && m.swing <= 0 && m.travel != null
          ? m.travel
          : m.yaw
    const target = PI - heading
    if (body.userData.ready) {
      const delta = target - body.rotation.y
      body.rotation.y +=
        Math.atan2(Math.sin(delta), Math.cos(delta)) *
        (1 - Math.exp(-Math.max(0, t - body.userData.time) * 13))
    } else body.rotation.y = target
    body.userData.ready = true
    body.userData.time = t
    const tilt = m.beast && m.hp <= 0 ? clamp(1 - m.fall, 0, 1) : 0
    body.rotation.x = tilt * 1.48 - Math.max(0, m.hurt) * 0.62
    body.position.y = (m.y || 0) - tilt * tilt * 1.4
    const step = Math.sin(m.cycle) * Math.min(0.55, m.moving * 0.21)
    animate(t, Math.sin(PI * clamp(m.swing / 0.48, 0, 1)), step, speaking, talking)
    signal.visible = m.wind > 0 || m.hurt > 0
    frost.visible = m.stun > 0
  }
}
