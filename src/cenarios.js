import * as T from 'three'
import { PI, group } from './arte.js'
import { ground, random, width, exit } from './mundo.js'

// Fog, sky light, rim, ground and zenith colors are in sRGB.
const colors = [
  [0x223e49, 0xc8e5ff, 0xa2dafa, 0x2c211b, 0x071321],
  [0x963223, 0xffbf8a, 0xff8a4b, 0x5f1b11, 0x200f17],
  [0x783544, 0xd5caff, 0xf28f6a, 0x451322, 0x190d23],
  [0x466a8b, 0xc9e8ff, 0x8bd4ff, 0x354367, 0x101e34],
  [0xdcc1a6, 0xffecd2, 0xffdfa2, 0x786757, 0x526fa0],
  [0xc8d6b0, 0xfff9d5, 0xffdb8b, 0x52664a, 0x4879ae],
  [0x405589, 0xc5dfff, 0xffdc96, 0x343460, 0x071129],
  [0xecd9b7, 0xe3eeff, 0xffefc8, 0x716280, 0x305389],
]
function heavens(scene, art, i, skyID, zenith, fog) {
  const shader = new T.ShaderMaterial({
    uniforms: {
      panorama: { value: art.tex.sky },
      idx: { value: skyID },
      topColor: { value: new T.Color(zenith) },
      mist: { value: new T.Color(fog) },
    },
    side: T.BackSide,
    depthWrite: false,
    vertexShader:
      'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `
      varying vec3 ray;
      uniform sampler2D panorama;
      uniform float idx;
      uniform vec3 topColor, mist;
      void main(){
        vec3 d=normalize(ray);
        float a=atan(d.x,-d.z)/6.2831853;
        float u=abs(fract(a+.65)*2.-1.);
        float v=asin(d.y)*1.26+.235;
        vec3 c=texture2D(panorama,vec2(u,(3.-idx+clamp(v,.018,.981))*.25)).rgb;
        c=mix(c,topColor,smoothstep(.87,1.12,v));
        c=mix(mist,c,smoothstep(-.06,.15,v));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  })
  const sky = art.mesh(scene, new T.SphereGeometry(104, 36, 22), shader, 0, 0, 0)
  sky.frustumCulled = false
  sky.renderOrder = -10
  sky.castShadow = sky.receiveShadow = false
  return sky
}
function terrain(scene, a, game) {
  const i = game.i,
    n = 84
  const geometry = new T.PlaneGeometry(1, 1, n, n)
  geometry.rotateX(-PI / 2)
  const pos = geometry.attributes.position,
    uv = geometry.attributes.uv
  const color = [],
    bright = i >= 4
  for (let k = 0; k < pos.count; k++) {
    const z = pos.getZ(k) * 40,
      x = pos.getX(k) * 2 * width(i, z)
    pos.setXYZ(k, x, ground(i, x, z), z)
    uv.setXY(k, x / 5, z / 5)
    let l = 0.95
    for (const o of game.obstacles) {
      const d2 = (o.x - x) ** 2 + (o.z - z) ** 2
      if (d2 < 12) l *= 1 - 0.76 * Math.exp(-d2 / (o.r * o.r * 3 + 0.5))
    }
    const path = i === 0 || i === 5
    if (path) l *= 0.65 + 0.75 * Math.exp((-x * x) / 10)
    color.push(l, l, l)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  geometry.computeVertexNormals()
  const tile = a.tex.tiles[[2, 0, 0, 1, 0, 2, 3, 3][i]]
  const floor = new T.MeshPhongMaterial({
    map: tile,
    vertexColors: true,
    color: i === 3 ? 0x98e5ff : i === 6 ? 0x7f8cac : 0xffffff,
    bumpMap: tile,
    bumpScale: i === 3 ? 0.05 : 0.24,
    shininess: i === 3 ? 80 : 25,
    specular: i === 3 ? 0xb1def9 : 0x2b2522,
  })
  a.mesh(scene, geometry, floor, 0, 0, 0).castShadow = false
  if (i !== 4) {
    const water = new T.MeshPhongMaterial({
      color: bright ? 0x96dce1 : i === 3 ? 0x36729e : 0x350e0a,
      shininess: 70,
      emissive: i === 1 || i === 2 ? 0x4f1205 : 0x061322,
      specular: 0xfbc084,
      bumpMap: a.tex.tiles[1],
      bumpScale: 0.18,
    })
    const o = a.mesh(scene, 'box', water, 0, i === 1 ? -0.8 : -2.4, 0, 134, 0.28, 134)
    o.castShadow = false
    water.bumpMap = water.bumpMap.clone()
    water.bumpMap.repeat.set(18, 18)
    water.bumpMap.needsUpdate = true
    return water.bumpMap
  }
}
export function makeLevel(scene, a, game, high) {
  const i = game.i,
    rng = random(417 + i),
    [fog, light, sun, earth, top] = colors[i],
    bright = i >= 4
  const stone = new T.MeshPhongMaterial({
    color: bright ? (i === 6 ? 0x8391ad : 0xe1d1af) : 0x908887,
    map: a.tex.tiles[bright ? 3 : 1],
    shininess: 13,
  })
  const dark = new T.MeshPhongMaterial({ color: bright ? 0x8a7159 : 0x504b49, map: a.tex.tiles[1] })
  const brass = '@#ba8951',
    fire = bright ? '!#fff6c6' : '!#ffad43',
    flame = i === 3 ? '#5adcff' : bright ? '#ffe79a' : '#ff6f1c'
  const sky = heavens(scene, a, i, game.region.sky, top, fog)
  scene.fog = new T.FogExp2(fog, [0.039, 0.033, 0.035, 0.035, 0.024, 0.031, 0.022, 0.02][i])
  const sunLight = new T.DirectionalLight(sun, bright ? 2.35 : 2.02)
  sunLight.position.set(-18, 25, -12)
  sunLight.castShadow = high
  Object.assign(sunLight.shadow.camera, {
    left: -28,
    right: 28,
    bottom: -28,
    top: 28,
    near: 1,
    far: 78,
  })
  sunLight.shadow.mapSize.set(1536, 1536)
  sunLight.shadow.normalBias = 0.032
  scene.add(sunLight, new T.HemisphereLight(light, earth, bright ? 1.58 : 1.38))
  const side = new T.DirectionalLight(0xffca9d, bright ? 0.36 : 0.55)
  side.position.set(5, 4, 16)
  scene.add(side)
  const water = terrain(scene, a, game)
  const env = group(scene),
    fires = [],
    wings = [],
    rings = []
  const mesh = a.mesh.bind(a),
    beam = a.beam.bind(a)
  function col(p, h, r) {
    mesh(p, 'rod', stone, 0, h / 2, 0, r * 0.75, h, r * 0.75)
    for (const [y, w, t] of [
      [0.15, 1.38, 0.3],
      [0.39, 1.14, 0.2],
      [0.6, 1, 0.16],
      [h - 0.35, 0.94, 0.19],
      [h - 0.1, 1.26, 0.28],
    ])
      mesh(p, 'rod', y === 0.6 || y === h - 0.35 ? brass : stone, 0, y, 0, w * r, t, w * r)
    for (let j = 0; j < 8; j++) {
      const ang = (PI * j) / 4
      mesh(
        p,
        'rod',
        stone,
        Math.cos(ang) * r * 0.73,
        h * 0.5,
        Math.sin(ang) * r * 0.73,
        r * 0.108,
        h - 0.48,
        r * 0.108,
      )
    }
  }
  function arch(p, r, h, gothic = true) {
    for (const s of [-1, 1]) {
      col(group(p, r * s, 0, 0), h, 0.58)
      if (gothic) {
        mesh(p, 'spike', dark, r * s, h + 1.47, 0, 0.66, 3, 0.66)
        mesh(p, 'spike', brass, r * s, h + 3.36, 0, 0.12, 0.9, 0.12)
      }
      let prev = [r * s, h, 0]
      for (let j = 1; j <= 9; j++) {
        const t = (PI * 0.5 * j) / 9
        const next = [r * s * Math.cos(t), h + r * (Math.sin(t) + (gothic ? 0.38 * t : 0)), 0]
        beam(p, prev, next, 0.48, stone, 'rod')
        beam(p, [prev[0], prev[1] - 0.28, 0.32], [next[0], next[1] - 0.28, 0.32], 0.075, brass, 'rod')
        prev = next
      }
    }
  }
  for (const o of game.scenery) {
    const { x, y, z, r, h, kind } = o
    const p = group(env, x, y, z)
    p.rotation.y = o.spin
    if (kind === 'pillar') {
      col(p, h, r)
      if (h > 7) {
        mesh(p, 'spike', brass, 0, h + 0.91, 0, 0.55, 1.9, 0.55)
        mesh(p, 'ball', fire, 0, h + 1.98, 0, 0.12)
      }
    } else if (kind === 'tree' || kind === 'cypress') {
      for (let k = 0; k < 4; k++) {
        const angle = k * 1.57
        beam(
          p,
          [0, 0.47, 0],
          [Math.cos(angle) * r * 2.4, -0.22, Math.sin(angle) * r * 2.4],
          r * 0.55,
          dark,
          'spike',
        )
      }
      const dx = rng() * 1.6 - 0.8
      beam(p, [0, -0.35, 0], [dx, h * 0.59, 0], r, dark)
      if (kind === 'cypress') {
        for (let k = 0; k < 4; k++)
          mesh(
            p,
            'rock',
            k % 2 ? '#355433' : '#526c32',
            dx,
            h * (0.39 + k * 0.14),
            0,
            1.34 - k * 0.19,
            h * 0.29,
            1.2 - k * 0.17,
          )
      } else {
        beam(p, [dx, h * 0.59, 0], [dx + 0.74, h, 0], r * 0.69, dark, 'spike')
        for (let j = 0; j < 5; j++) {
          const ry = h * (0.31 + j * 0.11),
            len = (rng() + 0.5) * 2.84,
            ang = rng() * 6.28
          const end = [dx + len * Math.sin(ang), ry + 1.24 + rng(), len * Math.cos(ang)]
          beam(p, [dx * 0.8, ry, 0], end, r * 0.39, dark)
          beam(p, end, [end[0] + Math.sin(ang), end[1] + 1.8, end[2] + 0.5], r * 0.23, dark, 'spike')
          beam(
            p,
            end,
            [end[0] + Math.cos(ang) * 1.55, end[1] + 1, end[2] + 1.55],
            r * 0.22,
            dark,
            'spike',
          )
        }
      }
    } else if (kind === 'ice') {
      mesh(p, 'diamond', '@#6faac6', 0, 0.19, 0, r, h * 1.5, r).rotation.z = rng() * 0.47
    } else if (kind === 'rock') mesh(p, 'rock', dark, 0, 0.1, 0, r, h, r)
    else if (kind === 'torch') {
      mesh(p, 'rod', dark, 0, 0.9, 0, 0.14, 1.8, 0.14)
      mesh(p, 'limb', brass, 0, 1.78, 0, 0.46, 0.48, 0.46).rotation.z = PI
      mesh(p, 'rod', brass, 0, 0.18, 0, 0.45, 0.36, 0.45)
      const flameMesh = group(scene, x, y + 2.26, z)
      for (let j = 0; j < 5; j++) {
        const o = mesh(
          flameMesh,
          'spike',
          j % 2 ? fire : '!#fff9d3',
          Math.sin(j * 4.94) * 0.109,
          0.15,
          Math.cos(j * 4.94) * 0.097,
          0.132,
          0.7 + rng() * 0.83,
          0.127,
        )
        o.rotation.z = (rng() - 0.5) * 0.49
      }
      const halo = a.glow(scene, flame, x, y + 2.34, z, 4.2, 0.85)
      fires.push({ x, y: y + 2.2, z, flameMesh, halo })
    }
  }
  const door = group(env, 0, ground(i, 0, -18), -18)
  if (i === 1 || i === 5 || i === 7) {
    for (const s of [-1, 1]) col(group(door, 2.96 * s, 0, 0), i === 7 ? 3.8 : 5.35, 0.77)
    if (i === 1) mesh(door, 'box', dark, 0, 5.6, 0, 7.83, 0.71, 1.4)
  } else arch(door, 2.96, i === 3 ? 3.2 : 4.3, i < 5)
  if (i === 1) {
    for (const s of [-1, 1]) {
      for (let k = 0; k < 16; k++) {
        const t = k / 15
        const link = mesh(
          env,
          'band',
          brass,
          s * 8.5,
          3.7 + 4 * (t - 0.5) ** 2,
          -6 + 12 * t,
          0.22,
          0.48,
          0.22,
        )
        link.rotation.y = k % 2 ? 1.55 : 0.71
        link.rotation.x = 1.57
      }
    }
  }
  if (i === 2) {
    for (let k = 0; k < 38; k++) {
      const t = rng() * PI * 2,
        r = 11 + rng() * 10
      const page = mesh(
        env,
        'box',
        '#c5aa88',
        Math.cos(t) * r,
        2 + rng() * 8,
        Math.sin(t) * r,
        0.36,
        0.028,
        0.5,
      )
      page.rotation.set(rng() * 3, t, rng())
    }
  }
  if (i === 5)
    for (const { x, z } of game.items) {
      const f = group(env, x, ground(i, x, z), z)
      mesh(f, 'rod', stone, 0, 0.11, 0, 1.51, 0.18, 1.51)
      mesh(f, 'rod', '@#54b0cb', 0, 0.2, 0, 1.37, 0.04, 1.37)
      mesh(f, 'band', brass, 0, 0.24, 0, 1.5).rotation.x = PI / 2
    }
  const doorGlow = a.glow(scene, flame, 0, ground(i, 0, -18) + 2.65, -18, 10, 0.64)
  for (let j = 0; j < 3; j++) {
    const r = 2.48 - j * 0.21
    const hoop = mesh(scene, 'ring', j === 0 ? brass : fire, 0, ground(i, 0, -18) + 3, -18, r, r, 0.6)
    rings.push(hoop)
  }
  if ([0, 1, 2, 4, 5].includes(i)) {
    for (let k = 0; k < 40; k++) {
      const x = (24 + rng() * 18) * (k % 2 ? 1 : -1),
        z = rng() * 75 - 42,
        h = rng() * 16 + 2
      mesh(env, 'rock', dark, x, -5, z, 5, h, 6)
      if (i === 1 || i === 2) {
        mesh(env, 'box', dark, x, h * 0.48, z, 3, h, 3)
        mesh(env, 'spike', dark, x, h + 4, z, 2.11, 9, 2.11)
        for (let n = 0; n < 4; n++)
          mesh(env, 'box', fire, x - Math.sign(x) * 1.51, h - n * 2 - 1, z, 0.04, 1, 0.25)
      }
    }
  }
  if (i === 0 || i === 5 || i === 4) {
    for (let k = 0; k < 1900; k++) {
      const z = rng() * 39 - 20,
        x = (1.8 + rng() * 15) * (k % 2 ? 1 : -1)
      if (i === 4 && Math.abs(x) < 10) continue
      const y = ground(i, x, z)
      const col = i === 0 ? '#504631' : k % 3 ? '#526933' : '#879044'
      mesh(env, 'spike', col, x, y + 0.047, z, 0.038, 0.08 + rng() * 0.51, 0.022).rotation.z =
        rng() - 0.5
      if (i === 5 && k % 4 === 0)
        mesh(env, 'small', k % 3 ? '#e2a0aa' : '#fff3cb', x, y + 0.29, z, 0.084, 0.066, 0.084)
    }
  }
  if (i === 1) {
    for (const s of [-1, 1]) {
      for (let k = -8; k <= 8; k++) mesh(env, 'box', dark, s * 9, 0.32, k * 2.4, 0.6, 0.67, 1.9)
      for (let j = 0; j < 32; j++)
        mesh(
          env,
          'box',
          '!#cc4117',
          s * (11 + rng() * 10),
          -0.65,
          rng() * 50 - 25,
          rng() * 3,
          0.02,
          0.04 + rng() * 0.16,
        )
    }
    const boat = group(env, 0, -0.82, -22)
    mesh(boat, 'rock', '#392321', 0, 0.45, 0, 5.5, 1.33, 1.9)
    beam(boat, [0, 0.5, 0], [0.2, 10, 0], 0.11, brass)
    a.panel(
      boat,
      [
        [0.2, 9, 0],
        [0.1, 3, 0],
        [-3.5, 3, -0.8],
      ],
      '#842416',
    )
  }
  if (i === 2 || i === 4 || i >= 6) {
    for (let k = 0; k < 14; k++) {
      const t = (2 * PI * k) / 14
      const p = group(env, 25 * Math.sin(t), i === 4 ? 1 : -3, 25 * Math.cos(t))
      p.rotation.y = t
      if (i !== 4 || Math.abs(Math.sin(t)) > 0.5) arch(p, 5.45, 10.7, i === 2)
    }
  }
  if (i === 3) {
    const p = group(scene, 0, -3, -29)
    mesh(p, 'ball', dark, 0, 6, 0, 5, 9, 3.75)
    for (let j = -1; j <= 1; j++) {
      const head = group(p, j * 2.65, 15 - Math.abs(j), 1.2)
      head.rotation.y = j * 0.51
      mesh(head, 'rock', dark, 0, 0, 0, 2.45, 3, 2.2)
      for (const s of [-1, 1]) {
        beam(head, [s * 1.45, 1.3, 0], [s * 2.45, 5, -0.64], 0.76, dark, 'spike')
        mesh(head, 'ball', '!#ff531c', s * 0.73, 0.15, 2, 0.53, 0.13, 0.21)
        a.glow(head, '#ff280d', s * 0.73, 0.15, 2.32, 2.5)
      }
    }
    for (const s of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const wing = group(p, 2.4 * s, 9 - j * 2, 0)
        wing.scale.x = s
        wing.rotation.z = 0.3 - j * 0.52
        a.panel(
          wing,
          [
            [0, 0, 0],
            [9, 10, -1],
            [24, 13, 0],
            [19, 6, 1],
            [16, 7, 0],
            [12, 1, 0],
            [9, 3, 0],
            [6, -2, 1],
          ],
          '#192333',
        )
        for (const [x, y] of [
          [9, 10],
          [24, 13],
          [19, 6],
          [12, 1],
          [6, -2],
        ])
          beam(wing, [0, 0, 0], [x, y, 0], 0.56, dark, 'spike')
        wings.push(wing)
      }
  }
  if (i >= 6) {
    const orb = group(scene, 0, 12, -27)
    for (let j = 0; j < (i === 6 ? 9 : 3); j++) {
      const r = i === 6 ? 6 + j * 1.55 : 8
      const o = mesh(orb, 'ring', j % 2 ? '!#ffdc87' : '!#fff8de', 0, 0, 0, r, r, 0.59)
      o.rotation.y = j * 1.04
      o.rotation.x = j * 0.69
      rings.push(o)
    }
    if (i === 7)
      for (let j = 0; j < 48; j++) {
        const petal = group(orb)
        petal.rotation.z = (j * PI) / 8 + (j % 3) * 0.14
        const r = 6 + (j % 3) * 3.6
        mesh(
          petal,
          'ball',
          j % 3 ? '#fff0d1' : '#f4dfc7',
          0,
          r,
          -4 - (j % 3),
          2.6,
          r,
          0.9,
        ).rotation.x = 0.46
      }
    mesh(orb, 'ball', '!#fff3be', 0, 0, 0, 3.4)
    a.glow(orb, '#ffde91', 0, 0, 3, 38, 1)
  }
  const pickups = game.items.map((it) => {
    const { x, z } = it,
      y = ground(i, x, z)
    const root = group(scene, x, y, z)
    mesh(root, 'rod', stone, 0, 0.28, 0, 0.51, 0.56, 0.51)
    mesh(root, 'rod', brass, 0, 0.62, 0, 0.64, 0.11, 0.64)
    const rune = group(root, 0, 1.46, 0)
    mesh(rune, 'ring', fire, 0, 0, 0, 0.48)
    const c = i === 5 && it.id === 0 ? '!#82f6ff' : fire
    if (i === 2) {
      mesh(rune, 'box', '#ffe6ae', 0, 0, 0, 0.48, 0.58, 0.04)
      for (let j = 0; j < 6; j++)
        mesh(rune, 'box', '#774630', 0, 0.17 - j * 0.062, 0.025, 0.34, 0.012, 0.012)
    } else mesh(rune, 'diamond', c, 0, 0, 0, 0.21, 0.41, 0.21)
    a.glow(rune, c.slice(1), 0, 0, 0, 2.8)
    return { it, root, rune }
  })
  const relic = group(scene, game.star.x, ground(i, game.star.x, game.star.z) + 1.15, game.star.z)
  for (let n = 0; n < 4; n++)
    mesh(relic, 'diamond', '!#98f6ff', 0, 0, 0, 0.08, n % 2 ? 0.35 : 0.52, 0.08).rotation.z =
      (n * PI) / 4
  a.glow(relic, '#66cbff', 0, 0, 0, 3.4, 0.98)
  a.instance(env)
  const lights = Array.from({ length: high ? 3 : 2 }, () => {
    const l = new T.PointLight(flame, 13, 8, 1.7)
    scene.add(l)
    return l
  })
  const glow = new T.PointLight(0xffbf74, 4.3, 5)
  scene.add(glow)
  const motes = new T.BufferGeometry(),
    arr = new Float32Array((high ? 1250 : 570) * 3)
  for (let k = 0; k < arr.length; k += 3) {
    arr[k] = rng() * 40 - 20
    arr[k + 1] = rng() * 16
    arr[k + 2] = rng() * 42 - 21
  }
  motes.setAttribute('position', new T.BufferAttribute(arr, 3))
  scene.add(
    new T.Points(
      motes,
      new T.PointsMaterial({
        color: i === 3 ? 0xe1fcff : bright ? 0xffeaac : 0xff9a46,
        size: 0.079,
        map: a.tex.light,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    ),
  )
  const animate = (t, dt, camera) => {
    relic.visible = !game.star.taken
    relic.rotation.y = t * 1.48
    relic.rotation.z = 0.22 * Math.cos(t * 1.62)
    relic.position.y = ground(i, game.star.x, game.star.z) + 1.15 + Math.sin(t * 2.4) * 0.18
    sky.position.copy(camera.position)
    if (water) water.offset.y = t * 0.023
    glow.position.copy(camera.position)
    glow.position.y -= 0.42
    for (const f of fires) {
      f.dist = (camera.position.x - f.x) ** 2 + (camera.position.z - f.z) ** 2
      f.flameMesh.rotation.y = t * 2.4 + f.z
      f.flameMesh.scale.y = 0.67 + Math.sin(t * 9 + f.x) * 0.115 + Math.sin(t * 21 + f.z) * 0.082
      f.halo.material.opacity = 0.64 + 0.28 * f.flameMesh.scale.y
    }
    const sorted = [...fires].sort((a, b) => a.dist - b.dist)
    lights.forEach((l, j) => {
      const f = sorted[j]
      l.position.set(f.x, f.y, f.z)
      l.intensity = 11 + f.flameMesh.scale.y * 5
    })
    for (const w of wings) w.rotation.y = Math.sin(t * 0.73) * 0.46
    rings.forEach((r, j) => {
      r.rotation.y = j < 3 ? 0.19 * Math.sin(t + j) : t * (0.14 + j * 0.018) + j * 1.4
    })
    doorGlow.material.opacity = game.data.free || game.target === exit ? 0.95 : 0.28
    for (const { it, root, rune } of pickups) {
      root.visible = !it.taken
      rune.position.y = 1.52 + 0.12 * Math.sin(t * 2 + it.id)
      rune.rotation.y = t * 1.41
    }
    for (let k = 0; k < arr.length; k += 3) {
      arr[k] += (i === 2 ? 4.7 : Math.sin(k + t) * 0.31) * dt
      arr[k + 1] += (i === 3 ? -1.2 : 0.48) * dt
      if (arr[k] > 20) arr[k] = -20
      if (arr[k + 1] > 16) arr[k + 1] = 0
      if (arr[k + 1] < 0) arr[k + 1] = 16
    }
    motes.attributes.position.needsUpdate = true
  }
  animate.dispose = () => water?.dispose()
  return animate
}
