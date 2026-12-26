import * as T from 'three'
import male from '../assets/humano-m.gz'
import female from '../assets/humano-f.gz'
import land from '../assets/movimentos.gz'
import mocap from '../assets/mocap.gz'
import water from '../assets/water-motion.gz'
import castURI from '../assets/rostos.webp'
import { group } from './meshes.js'
import { clamp } from './physics.js'
import { MotionMatcher, strides } from './motion-matching.js'
export { MotionMatcher, strides, matchActionEntry } from './motion-matching.js'
import { Gait, footPlacement } from './locomotion.js'
import { upperBody, palmOffset } from './upper-body.js'
import { playerGestures } from './gestures.js'
export { castURI, playerGestures }
export const aquaticActors = () => actors(water)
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
  const [man, woman, tracks, captured] = await loadActors(
    library === land ? [male, female, library, mocap] : [male, female, library]
  )
  const makeClip = (key, [length, curves]) => new T.AnimationClip(
    key, length,
    curves.map(([name, t, v]) => name.endsWith('position')
      ? new T.VectorKeyframeTrack(name, t, v)
      : new T.QuaternionKeyframeTrack(name, t, v)),
  )
  const clips = Object.fromEntries(Object.entries({ ...tracks, ...captured }).map(([key,value]) => [key,makeClip(key,value)]))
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
export function bodyMesh(root, skeleton, source, { map = null, omit, color, fullHead = false }) {
  const { points, joints, weights } = source
  const cut = fullHead ? Infinity : source.headCut ?? Infinity
  const exclude = omit || cut !== Infinity
  const hide = (x, y, z) => y > cut || omit?.(x, y, z)
  // Three copies an index array into a typed attribute. Only allocate a
  // filtered list for clothing cutouts, never a temporary array per face.
  const indices = exclude ? [] : source.indices,
    uv = [],
    colors = []
  if (exclude) {
    const hidden = (i) => hide(points[i * 3], points[i * 3 + 1], points[i * 3 + 2])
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
// Fitted everyday clothing built directly on the anatomical surface. The
// extra volume follows its vertex normals and the original joint weights,
// so sleeve and shoulder stay continuous through a bend (one draw per body).
export function fittedOutfit(rig, source, { coat, trousers, skin: tone, shoes, fullHead = true }) {
  const mesh = bodyMesh(rig.root, rig.skeleton, source, {
    fullHead,
    color(x,y,z) {
      const hand = Math.abs(x) > 0.68 && y > 1.17
      const head = y > source.headCut && Math.abs(x) < 0.14
      if (hand || head) return tone
      if (y < 0.115) return shoes
      if (y < 0.975) return trousers
      return coat
    },
  })
  const { position, color, normal } = mesh.geometry.attributes
  const trim = coat.clone().multiplyScalar(0.72)
  const c = new T.Color()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const a = Math.abs(x)
    const head = y > source.headCut && a < 0.14
    const hand = a > 0.68 && y > 1.17
    const edge = T.MathUtils.smoothstep(a, 0.64, 0.69)
    let pad = head || hand ? 0 : y < 0.115 ? 0.012 : y < 0.975 ? 0.016 : 0.027 * (1 - edge)
    if (y < 0.04) pad *= T.MathUtils.smoothstep(y,0,0.04)
    const wrinkle = 0.003 * Math.sin(29*y + 14*z) * Math.sin(14*x)
    if (pad > 0.001) {
      pad += wrinkle
      c.fromBufferAttribute(color,i)
      if ((y > 0.975 && y < 1.01 && a < 0.24) || (a > 0.63 && a < 0.68 && y > 1.17))
        c.lerp(trim,0.62)
      c.multiplyScalar(0.96 + 0.04 * Math.sin(x*27+y*33+z*29))
      color.setXYZ(i,c.r,c.g,c.b)
    }
    position.setXYZ(i,x+normal.getX(i)*pad,y+normal.getY(i)*pad,z+normal.getZ(i)*pad)
  }
  position.needsUpdate = color.needsUpdate = true
  mesh.geometry.computeVertexNormals()
  return mesh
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
    pose(weights, t, phase, sample = {}) {
      for (const [id, a] of entries) {
        a.weight = weights[id] ?? 0
        a.enabled = a.weight > 0
        if (a.enabled)
          a.time =
            sample[id] != null
              ? Math.min(clips[id].duration, Math.max(0, sample[id]))
              : phase != null && strides.includes(id)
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

// Flight is driven by actual contact, not horizontal input or timers.
// The normalized captured pose follows vertical velocity; landing plays once.
export class FlightPose {
  reset() {
    this.air = this.land = 0
    this.elapsed = 1
    this.flying = false
    this.peak = 0
  }
  constructor() { this.reset() }
  update(dt, body, enabled = true) {
    if (!enabled) return { blend: 0, jump: 0, land: 0, phase: 0, elapsed: 0 }
    const flying = body.grounded === false || (body.grounded == null && body.y > 0.01)
    if (flying && !this.flying) {
      this.peak = Math.max(3.5, body.vy || 0)
      this.land = 0
    }
    if (!flying && this.flying) {
      this.land = 1
      this.elapsed = 0
    }
    this.flying = flying
    this.air += ((flying ? 1 : 0) - this.air) * (1 - Math.exp(-24 * dt))
    if (!flying) {
      this.elapsed += dt
      this.land = 1 - T.MathUtils.smoothstep(this.elapsed, 0.1, 0.42)
      if (this.elapsed >= 0.42) this.land = 0
    }
    const jump = this.air * (1 - this.land), land = this.land
    return { blend: Math.min(1,jump + land), jump, land,
      phase: clamp(0.5 - (body.vy || 0) / Math.max(7, 2 * this.peak), 0, 0.999),
      elapsed: Math.min(0.419, this.elapsed) }
  }
}

export function landMotion({ root, bones, hands }, clips, floor, player = false) {
  const { jump, land } = clips
  const match = new MotionMatcher(clips)
  const clip = clipMixer(root, Object.fromEntries(['idle', ...strides, 'jump', 'land'].map(k=>[k,clips[k]])))
  const flight = new FlightPose()

  let air = 0
  const gestures = player && playerGestures(bones, clips)
  const point = new T.Vector3(),
    wrist = new T.Quaternion(),
    angles = new T.Euler()
  const gait = new Gait({ walkLength: 1.45, runLength: 2.53, runContact: 0.29 })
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
      air = 0
      flight.reset()
      gait.speed = 0
      feet?.reset()
    },
    pose(dt, time, body, detail = true, camera, driving = false) {
      const flying = body.grounded === false
      const reset = gait.update(dt, body, 1, body.facing ?? body.yaw)
      if (reset || flying) feet?.reset()
      air += ((flying ? 1 : 0) - air) * (1 - Math.exp(-18 * dt))
      feet?.restore()
      upper.restore()
      const sample = flight.update(dt, body, true)
      match.update(gait, dt, reset, flying, body.axisSign ?? 1)
      weights.idle = (1-gait.move)*(1-sample.blend)
      for (const name of strides) weights[name] = match.weights[name]*gait.move*(1-sample.blend)
      weights.jump = sample.jump
      weights.land = sample.land
      // Compensate the low-pass filter delay so heel strikes stay on the distance clock.
      const response = 30
      const lag = dt > 0 ? dt / Math.expm1(response * dt) : 0
      const advance = flying
        ? 0
        : (gait.speed * lag) / gait.length
      clip.pose(weights, time, (gait.phase + advance + 1) % 1,
        { jump: sample.phase * jump.duration, land: sample.elapsed })
      upper.save()
      feet?.save()
      if (rest)
        for (const [bone, q, p] of rest) {
          const gain =
            (bone.name.startsWith('spine') ? 0.72 : 0.94) * (1 - gait.move * (1 - air * 0.78)) * (1 - sample.blend)
          bone.quaternion.slerp(q, gain)
          bone.position.lerp(p, gain)
        }
      // Filter the source motion, never the final foot contacts.
      const alpha = reset ? 1 : 1 - Math.exp(-response * dt)
      for (const { bone, q, p } of damped) {
        bone.position.copy(p.lerp(bone.position, alpha))
        bone.quaternion.copy(q.slerp(bone.quaternion, alpha))
      }
      if (feet && detail && !flying) {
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
export function humanFeatures(rig, source, owned, hairColor = 0x33251e) {
  const detail = rig.mount('Head', 0, 0, 0)
  const headGeometry = new T.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, 1.77)
  const hairMaterial = new T.MeshStandardMaterial({ color: hairColor, roughness: 0.92 })
  const hair = new T.Mesh(headGeometry, hairMaterial)
  const y = Math.max(...source.eyes.map(p => p[1]))
  hair.position.set(0, y + 0.073, -0.028)
  hair.scale.set(0.083, 0.079, 0.088)
  hair.rotation.x = -0.16
  detail.add(hair)
  hair.castShadow = true
  const eyeGeometry = new T.SphereGeometry(1, 12, 10)
  const white = new T.MeshStandardMaterial({ color: 0xe1d9cc, roughness: 0.38 })
  const iris = new T.MeshStandardMaterial({ color: 0x49372b, roughness: 0.32 })
  for (const p of source.eyes) {
    const eye = new T.Mesh(eyeGeometry, white)
    eye.position.fromArray(p)
    eye.scale.setScalar(0.0115)
    detail.add(eye)
    const pupil = new T.Mesh(eyeGeometry, iris)
    pupil.position.set(0, 0, 0.91)
    pupil.scale.set(0.52, 0.52, 0.16)
    eye.add(pupil)
  }
  owned.push(headGeometry, hairMaterial, eyeGeometry, white, iris)
  return detail
}

// MakeHuman face follows the same rig as the body. Keep headwear on a
// separate socket so hiding it in first person never hides the skeleton.
export function humanHead(rig, source, hair, owned=[]) {
  const detail=humanFeatures(rig,source,owned,hair)
  const [x,y]=source.eyes[0]
  const head=rig.mount('Head',0,y-0.015,0)
  const eyes=detail.children.slice(1)
  function animate(time) {
    const blink = Math.max(0,1-Math.abs((time+Math.abs(x)*20)%4.1-2)/0.09)
    for(const eye of eyes) eye.scale.y=0.0115*(1-0.94*blink)
  }
  return {head,detail,animate}
}

export { Gait, footPlacement } from './locomotion.js'
export { upperBody, palmOffset } from './upper-body.js'
export { poseLayer } from './pose-layer.js'
