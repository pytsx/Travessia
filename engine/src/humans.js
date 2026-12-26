import * as T from 'three'
import male from '../assets/peregrino.gz'
import female from '../assets/peregrina.gz'
import land from '../assets/movimentos.gz'
import water from '../assets/water-motion.gz'
import castURI from '../assets/rostos.webp'
import anatomy from '../assets/anatomia.json'
import { canvas, group } from './meshes.js'
import { clamp } from './physics.js'
import { Gait, footPlacement } from './locomotion.js'
import { upperBody, palmOffset } from './upper-body.js'
import { playerGestures } from './gestures.js'
export { castURI, playerGestures }
export const aquaticActors = () => actors(water)
export async function portraitTextures() {
  const img = new Image()
  img.src = castURI
  await img.decode()
  const w = img.width / 3,
    h = img.height / 2
  return Array.from({ length: anatomy.uv.length }, (_, i) =>
    canvas(384, (ctx, n) =>
      ctx.drawImage(img, (i % 3) * w + 3, Math.floor(i / 3) * h + 3, w - 6, h - 6, 0, 0, n, n),
    ),
  )
}
async function decodeActors(buffers) {
  return Promise.all(
    buffers.map((data) =>
      new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json(),
    ),
  )
}
async function loadActors(buffers) {
  if (typeof Worker === 'undefined') return decodeActors(buffers)
  let url, worker, timeout
  try {
    const source =
      'onmessage=async e=>{try{postMessage(await (' +
      decodeActors.toString() +
      ')(e.data))}catch{postMessage(null)}}'
    url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    worker = new Worker(url)
    const result = await new Promise((resolve, reject) => {
      timeout = setTimeout(reject, 8000)
      worker.onmessage = (e) => resolve(e.data)
      worker.onerror = (e) => {
        e.preventDefault()
        reject()
      }
      worker.onmessageerror = reject
      worker.postMessage(buffers)
    })
    if (result) return result
  } catch {
    // Embedded pages may disallow blob workers. Keep the originals for fallback.
  } finally {
    clearTimeout(timeout)
    worker?.terminate()
    if (url) URL.revokeObjectURL(url)
  }
  return decodeActors(buffers)
}
export async function actors(library = land) {
  const [man, woman, tracks] = await loadActors([male, female, library])
  const clips = {}
  for (const [key, [length, curves]] of Object.entries(tracks)) {
    clips[key] = new T.AnimationClip(
      key,
      length,
      curves.map(([name, t, v]) =>
        name.endsWith('position')
          ? new T.VectorKeyframeTrack(name, t, v)
          : new T.QuaternionKeyframeTrack(name, t, v),
      ),
    )
  }
  return { man, woman, clips }
}
export function skin(root, skeleton, points, joints, weights, indices, uv, material, colors) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4))
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (colors) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new T.SkinnedMesh(geo, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1.85)
  mesh.bind(skeleton, new T.Matrix4())
  mesh.normalizeSkinWeights()
  root.add(mesh)
  return mesh
}

// Hidden high-detail rigs do not drive the distant silhouette. On re-entry
// update the whole chain before any depth, reflection or color draw.
class RigRoot extends T.Group {
  updateMatrixWorld(force) {
    if (this.visible) super.updateMatrixWorld(force)
  }
}
export function humanRig(parent, source) {
  const root = new RigRoot()
  parent.add(root)
  root.name = 'Humano'
  const list = source.rig.map(([name, , p, q]) => {
    const b = new T.Bone()
    b.name = name
    b.position.fromArray(p)
    b.quaternion.fromArray(q).normalize()
    return b
  })
  const bones = Object.fromEntries(list.map((b) => [b.name, b]))
  source.rig.forEach(([, index], i) => (list[index] || root).add(list[i]))
  // Inverse bind matrices must be in model space, independent of parent transforms.
  list[0].updateMatrixWorld(true)
  const skeleton = new T.Skeleton(list)
  function mount(name, x, y, z) {
    const bone = bones[name],
      o = group(bone)
    o.position.set(x, y, z).applyMatrix4(bone.matrixWorld.clone().invert())
    o.quaternion.copy(new T.Quaternion().setFromRotationMatrix(bone.matrixWorld)).invert()
    return o
  }

  const grips = new Map()
  function hold(side, object, radius = 0.016) {
    const hand = bones['hand_' + side]
    if (!hand) throw new RangeError('Expected a left or right hand')
    release(side)
    for (const [other, held] of grips) if (held.object === object) release(other)
    const socket = group(hand)
    socket.position.copy(palmOffset(side, radius))
    socket.add(object)
    grips.set(side, { socket, object, radius })
    return object
  }
  function release(side) {
    const held = grips.get(side)
    if (!held) return
    const { object, socket } = held
    object.removeFromParent()
    socket.removeFromParent()
    grips.delete(side)
    return object
  }
  const hands = {
    hold,
    release,
    pose(upper) {
      for (const [side, { radius }] of grips) upper.grip(side, 1, radius)
    },
  }
  return { root, bones, skeleton, mount, list, hands }
}

export function bindHumanMesh(root, skeleton, { geometry, material, boundingSphere }) {
  const mesh = new T.SkinnedMesh(geometry, material)
  mesh.boundingSphere = boundingSphere.clone()
  mesh.castShadow = mesh.receiveShadow = true
  mesh.bind(skeleton, new T.Matrix4())
  root.add(mesh)
  return mesh
}
export function bodyMesh(root, skeleton, source, { map = null, omit, color }) {
  const { points, joints, weights } = source
  // Three copies an index array into a typed attribute. Only allocate a
  // filtered list for clothing cutouts, never a temporary array per face.
  const indices = omit ? [] : source.indices,
    uv = [],
    colors = []
  if (omit) {
    const hidden = (i) => omit(points[i * 3], points[i * 3 + 1], points[i * 3 + 2])
    const faces = source.indices
    for (let k = 0; k < faces.length; k += 3) {
      const a = faces[k],
        b = faces[k + 1],
        c = faces[k + 2]
      if (!(hidden(a) && hidden(b) && hidden(c))) indices.push(a, b, c)
    }
  }
  for (let k = 0; k < points.length; k += 3) {
    const x = points[k],
      y = points[k + 1],
      z = points[k + 2]
    colors.push(...color(x, y, z).toArray())
    uv.push(0.5 + x * 0.46 + z * 0.42, y * 0.54)
  }
  return skin(
    root,
    skeleton,
    points,
    joints,
    weights,
    indices,
    uv,
    new T.MeshPhongMaterial({ vertexColors: true, map, shininess: 8, specular: 0x121016 }),
    colors,
  )
}
// Tailored rings in rest space. Interpolate spinal weights across each panel.
export function jacket(rig, { female = false, color, trim, trousers, stripe = false }) {
  const points = [],
    indices = [],
    uv = [],
    joints = [],
    weights = [],
    colors = []
  const rows = [
    [0.945, 0.233, 0.193, trim],
    [0.978, 0.232, 0.19, trim],
    [0.982, 0.23, 0.188, color],
    [1.1, 0.209, 0.159, color],
    [1.22, 0.218, 0.173, color],
    [1.295, 0.23, 0.184, color],
    [1.3, 0.231, 0.185, stripe ? trim : color],
    [1.34, 0.24, 0.186, stripe ? trim : color],
    [1.345, 0.24, 0.186, color],
    [1.43, 0.25, 0.176, color],
    [1.495, 0.195, 0.141, color],
    [1.54, 0.104, 0.108, trim],
    [1.57, 0.098, 0.101, trim],
    [1.57, 0.064, 0.066, trim],
  ]
  const bones = ['pelvis', 'spine_01', 'spine_02', 'spine_03'].map((name) =>
    rig.list.indexOf(rig.bones[name]),
  )
  const segments = 32
  for (const [row, [y, w, d, fabric]] of rows.entries()) {
    const t = clamp((y - 0.97) / 0.15, 0, 3),
      k = Math.min(2, Math.floor(t))
    for (let i = 0; i <= segments; i++) {
      const u = i / segments,
        a = u * Math.PI * 2
      const fold = 0.004 * Math.cos(12 * a + y * 3)
      points.push(
        Math.sin(a) * (w + fold) * (female ? 0.92 : 1),
        y - (female ? 0.036 : 0),
        Math.cos(a) * (d + fold) - 0.026,
      )
      uv.push(u, y)
      joints.push(bones[k], bones[k + 1], 0, 0)
      weights.push(1 - (t - k), t - k, 0, 0)
      colors.push(...(i === 0 || i === segments ? trim : fabric).toArray())
      if (row && i) {
        const b = points.length / 3 - 1,
          a0 = b - segments - 1
        indices.push(a0 - 1, a0, b, b, b - 1, a0 - 1)
      }
    }
  }
  // Loose sleeves taper toward the wrist and bend with both arm bones.
  for (const sign of [-1, 1]) {
    const side = sign > 0 ? 'l' : 'r'
    const arm = rig.list.indexOf(rig.bones['upperarm_' + side])
    const forearm = rig.list.indexOf(rig.bones['lowerarm_' + side])
    const sections = [
      [0.16, 0.087, 0],
      [0.24, 0.105, 0],
      [0.33, 0.089, 0],
      [0.415, 0.078, 0.38],
      [0.46, 0.077, 0.9],
      [0.51, 0.08, 1],
      [0.598, 0.063, 1],
      [0.6, 0.066, 1],
      [0.63, 0.061, 1],
    ]
    for (const [row, [distance, radius, blend]] of sections.entries()) {
      for (let i = 0; i <= 16; i++) {
        const a = (i * Math.PI) / 8,
          r = radius * (female ? 0.86 : 1)
        points.push(
          sign * distance * (female ? 0.9 : 1),
          (female ? 1.414 : 1.445) + Math.cos(a) * r,
          (female ? -0.05 : -0.071) + Math.sin(a) * r,
        )
        uv.push(i / 16, distance)
        joints.push(arm, forearm, 0, 0)
        weights.push(1 - blend, blend, 0, 0)
        colors.push(...(row >= 7 ? trim : color).toArray())
        if (row && i) {
          const b = points.length / 3 - 1
          indices.push(b - 18, b - 17, b, b, b - 1, b - 18)
        }
      }
    }
  }
  if (trousers)
    for (const sign of [-1, 1]) {
      const side = sign > 0 ? 'l' : 'r'
      const thigh = rig.list.indexOf(rig.bones['thigh_' + side])
      const calf = rig.list.indexOf(rig.bones['calf_' + side])
      const pelvis = rig.list.indexOf(rig.bones.pelvis)
      const sections = [
        [0.109, 0.071, -0.076, 1],
        [0.145, 0.075, -0.074, 1],
        [0.19, 0.071, -0.07, 1],
        [0.36, 0.088, -0.058, 1],
        [0.49, 0.089, -0.04, 0.9],
        [0.55, 0.092, -0.036, 0.44],
        [0.648, 0.1, -0.035, 0],
        [0.81, 0.115, -0.034, 0],
        [0.94, 0.108, -0.04, 0],
        [1.026, 0.096, -0.04, 0],
      ]
      for (const [row, [y, radius, z, lower]] of sections.entries()) {
        for (let i = 0; i <= 16; i++) {
          const angle = (i * Math.PI) / 8
          const hip = clamp((y - 0.8) * 4, 0, 1)
          points.push(
            sign * (0.114 - 0.027 * hip) + Math.sin(angle) * radius,
            y * (female ? 0.976 : 1),
            z + Math.cos(angle) * radius * 1.14,
          )
          joints.push(thigh, calf, pelvis, 0)
          weights.push(1 - lower - hip, lower, hip, 0)
          uv.push(i / 16, y)
          colors.push(...trousers.toArray())
          if (row && i) {
            const b = points.length / 3 - 1
            indices.push(b - 18, b - 17, b, b, b - 1, b - 18)
          }
        }
      }
    }
  return skin(
    rig.root,
    rig.skeleton,
    points,
    joints,
    weights,
    indices,
    uv,
    new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 4 }),
    colors,
  )
}
export function clipMixer(root, clips) {
  const mixer = new T.AnimationMixer(root)
  const actions = {}
  for (const [key, clip] of Object.entries(clips)) {
    const action = mixer.clipAction(clip).play()
    action.paused = true
    action.weight = 0
    actions[key] = action
  }

  const entries = Object.entries(actions)
  return {
    entries,
    mixer,
    actions,
    pose(weights, t, phase) {
      for (const [id, a] of entries) {
        a.weight = weights[id] ?? 0
        a.enabled = a.weight > 0
        if (a.enabled)
          a.time =
            phase != null && (id === 'walk' || id === 'run')
              ? phase * clips[id].duration
              : t % clips[id].duration
      }
      mixer.update(0)
    },
  }
}

// Ground locomotion for actors whose simulation reports their actual travel.
// Keep the body's lower silhouette and skinned arms in the eye camera.
export function eyeDrawRange(mesh, torsoHeight) {
  const {
    index,
    attributes: { position },
  } = mesh.geometry
  const arms = [],
    lower = [],
    hidden = []
  for (let i = 0; i < index.count; i += 3) {
    const tri = index.array.subarray(i, i + 3)
    const arm = tri.every((v) => position.getY(v) > 1.08 && Math.abs(position.getX(v)) > 0.25)
    const body = tri.every(
      (v) =>
        position.getY(v) < torsoHeight ||
        (position.getY(v) > 1.08 && Math.abs(position.getX(v)) > 0.25),
    )
    ;(arm ? arms : body ? lower : hidden).push(...tri)
  }
  index.array.set(arms)
  index.array.set(lower, arms.length)
  index.array.set(hidden, arms.length + lower.length)
  index.needsUpdate = true
  return { arms: arms.length, body: arms.length + lower.length }
}

export function landMotion({ root, bones, hands }, clips, floor, player = false) {
  const { idle, walk, run } = clips
  const clip = clipMixer(root, { idle, walk, run })
  let air = 0,
    landing = 0,
    wasAir = false
  const gestures = player && playerGestures(bones, clips)
  const point = new T.Vector3(),
    wrist = new T.Quaternion(),
    angles = new T.Euler()
  const gait = new Gait()
  const feet = floor && footPlacement(bones)
  const upper = upperBody(bones)
  const damped = ['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'].map(
    (name) => ({ bone: bones[name], p: new T.Vector3(), q: new T.Quaternion() }),
  )
  const weights = {}
  const rest =
    feet &&
    [
      bones.pelvis,
      bones.spine_01,
      bones.spine_02,
      bones.spine_03,
      ...feet.legs.flatMap((leg) => [leg.thigh, leg.calf, leg.foot]),
    ].map((bone) => [bone, bone.quaternion.clone(), bone.position.clone()])
  return {
    reset() {
      gait.x = gait.z = undefined
      air = landing = 0
      wasAir = false
      gait.speed = 0
      feet?.reset()
    },
    pose(dt, time, body, detail = true, camera, driving = false) {
      const flying = body.grounded === false
      const reset = gait.update(dt, body, 1, body.facing ?? body.yaw)
      if (reset || flying) feet?.reset()
      if (wasAir && !flying) landing = Math.min(1, air)
      wasAir = flying
      landing *= Math.exp(-12 * dt)
      air += ((flying ? 1 : 0) - air) * (1 - Math.exp(-18 * dt))
      feet?.restore()
      upper.restore()
      for (const name of ['idle', 'walk', 'run']) weights[name] = gait.weight(name)
      // Compensate the low-pass filter delay so heel strikes stay on the distance clock.
      const response = 30
      const lag = dt > 0 ? dt / Math.expm1(response * dt) : 0
      const advance = flying
        ? 0
        : (gait.direction * gait.speed * lag) / T.MathUtils.lerp(1.46, 3.45, gait.run)
      clip.pose(weights, time, (gait.phase + advance + 1) % 1)
      upper.save()
      feet?.save()
      if (rest)
        for (const [bone, q, p] of rest) {
          const gain =
            (bone.name.startsWith('spine') ? 0.72 : 0.94) * (1 - gait.move * (1 - air * 0.78))
          bone.quaternion.slerp(q, gain)
          bone.position.lerp(p, gain)
        }
      // Blend to a tucked takeoff and extend before contact. No cyclic
      // stride in flight, even when horizontal input stays pressed.
      if (air > 0.001) {
        const tuck = air * T.MathUtils.smoothstep(body.vy ?? 0, -4, 1)
        bones.thigh_l.rotateX(-0.43 * tuck)
        bones.calf_l.rotateX(0.66 * tuck)
        bones.calf_r.rotateX(0.32 * tuck)
      }
      // Filter the source motion, never the final foot contacts.
      const alpha = reset ? 1 : 1 - Math.exp(-response * dt)
      for (const { bone, q, p } of damped) {
        bone.position.copy(p.lerp(bone.position, alpha))
        bone.quaternion.copy(q.slerp(bone.quaternion, alpha))
      }
      if (feet && detail && !flying) {
        bones.pelvis.position.z -= 0.065 * landing
        feet.balance(gait, 1)
        feet.place(floor, gait, { clearance: 0.005, dt })
      } else feet?.reset()
      if (camera && driving) {
        // The wheel is a fixed contact in the driver's frame, independent of free look.
        for (const sign of [-1, 1]) {
          point.set(sign * 0.18, -0.15, -0.48).applyMatrix4(camera.matrixWorld)
          wrist.setFromEuler(angles.set(-1.18, 0, sign * 0.2)).premultiply(camera.quaternion)
          upper.hold(sign > 0 ? 'r' : 'l', point, wrist)
        }
      } else {
        if (camera && gestures) gestures(dt, gait, { camera, pitch: camera.rotation.x })
        hands.pose(upper)
      }
    },
  }
}
// Join the portrait perimeter to the temples and jaw, preserving the facial UVs.
const outline = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148,
  176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
]
export function faceMesh(head, texture, id) {
  const geo = new T.BufferGeometry()
  const points = anatomy.points.flatMap(([x, y, z]) => [x * 0.0155, y * 0.015, z * 0.014])
  const uv = anatomy.uv[id].flat()
  const count = points.length / 3
  for (const index of outline) {
    const x = points[index * 3],
      y = points[index * 3 + 1]
    points.push(x * 0.85, y * 0.76, -0.081)
    uv.push(...anatomy.uv[id][index])
  }
  const coords = new T.Float32BufferAttribute(points, 3)
  geo.setAttribute('position', coords)
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const inner = new Set([
    78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
  ])
  const tris = []
  for (let i = 0; i < anatomy.indices.length; i += 3) {
    const f = anatomy.indices.slice(i, i + 3)
    if (!f.every((k) => inner.has(k))) tris.push(...f)
  }
  for (let i = 0; i < outline.length; i++) {
    const next = (i + 1) % outline.length
    tris.push(outline[i], outline[next], count + i, outline[next], count + next, count + i)
  }
  geo.setIndex(tris)
  geo.computeVertexNormals()
  const skin = new T.MeshPhongMaterial({
    map: texture,
    color: new T.Color(1.28, 1.24, 1.23),
    shininess: 18,
    specular: 0x171310,
  })
  const face = new T.Mesh(geo, skin)
  face.castShadow = face.receiveShadow = true
  face.position.set(0, -0.004, 0.031)
  head.add(face)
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
  const glints = [-1, 1].map((side) => {
    const dot = new T.Mesh(
      new T.SphereGeometry(0.0015, 5, 4),
      new T.MeshBasicMaterial({ color: 0xfcdfb6 }),
    )
    dot.position.set(side * 0.051 - 0.002, 0.036, 0.091)
    head.add(dot)
    return dot
  })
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

const skullGeometry = new T.SphereGeometry(1, 14, 12)
export function humanHead(rig, { female, skin, texture, face }) {
  const head = rig.mount('Head', 0, female ? 1.673 : 1.718, -0.01)
  head.scale.set(0.86, 0.82, 0.83)
  const skull = new T.Mesh(skullGeometry, skin)
  skull.position.set(0, -0.012, -0.025)
  skull.scale.set(0.108, 0.141, 0.108)
  skull.castShadow = skull.receiveShadow = true
  head.add(skull)
  for (const sign of [-1, 1]) {
    const ear = new T.Mesh(skullGeometry, skin)
    ear.position.set(sign * 0.11, -0.009, -0.003)
    ear.scale.set(0.022, 0.041, 0.021)
    head.add(ear)
  }
  const neck = rig.mount('neck_01', 0, female ? 1.531 : 1.566, -0.022)
  const throat = new T.Mesh(skullGeometry, skin)
  throat.scale.set(0.057, 0.105, 0.064)
  throat.castShadow = throat.receiveShadow = true
  neck.add(throat)
  const detail = group(head)
  const animate = faceMesh(detail, texture, face)
  return { head, neck, detail, animate }
}

export { Gait, footPlacement } from './locomotion.js'
export { upperBody, palmOffset } from './upper-body.js'
export { poseLayer } from './pose-layer.js'
