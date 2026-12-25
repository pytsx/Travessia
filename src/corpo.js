import * as T from 'three'
import male from '../assets/peregrino.gz'
import female from '../assets/peregrina.gz'
import library from '../assets/movimentos.gz'
import { group, PI } from './arte.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp, ground } from './mundo.js'

export async function actors() {
  const [man, woman, tracks] = await Promise.all(
    [male, female, library].map(async (data) => {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
      return new Response(stream).json()
    }),
  )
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
function skin(root, skeleton, points, joints, weights, indices, uv, material, colors) {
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
// Solve a two-segment leg on uneven ground using the original knee as pole.
function bendLeg(thigh, calf, foot, rise) {
  const hip = thigh.getWorldPosition(new T.Vector3())
  const knee = calf.getWorldPosition(new T.Vector3())
  const ankle = foot.getWorldPosition(new T.Vector3())
  const orientation = foot.getWorldQuaternion(new T.Quaternion())
  const target = ankle.clone()
  target.y += rise
  const a = hip.distanceTo(knee),
    b = knee.distanceTo(ankle)
  const direction = target.clone().sub(hip)
  const d = clamp(direction.length(), Math.abs(a - b) + 0.0001, a + b - 0.0001)
  direction.normalize()
  const along = (a * a + d * d - b * b) / (2 * d)
  const pole = knee.clone().sub(hip)
  pole.addScaledVector(direction, -pole.dot(direction)).normalize()
  const joint = hip
    .clone()
    .addScaledVector(direction, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)))
  function aim(bone, current, end) {
    const pos = bone.getWorldPosition(new T.Vector3())
    const delta = new T.Quaternion().setFromUnitVectors(
      current.sub(pos).normalize(),
      end.clone().sub(pos).normalize(),
    )
    const base = bone.parent.getWorldQuaternion(new T.Quaternion())
    bone.quaternion.premultiply(base.clone().invert().multiply(delta).multiply(base))
  }
  aim(thigh, knee, joint)
  aim(calf, foot.getWorldPosition(ankle), target)
  foot.quaternion.copy(calf.getWorldQuaternion(new T.Quaternion()).invert().multiply(orientation))
}
function motion(root, m, clips, bones, sole, region, shadows) {
  const slopes = !!region.height || [0, 4, 5].includes(region)
  const sample = new T.Vector3()
  const scale = m.boss ? 2.03 : 1
  const floor = () => ground(region, sample.x, sample.z)
  // Save the sampled leg pose before IK. A held keyframe does not necessarily
  // rewrite every joint on the next mixer update.
  const originals = slopes
    ? ['thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'].map((name) => [
        bones[name],
        bones[name].quaternion.clone(),
      ])
    : []
  const mixer = new T.AnimationMixer(root)
  const actions = {}
  for (const [key, clip] of Object.entries(clips)) {
    const action = mixer.clipAction(clip).play()
    action.paused = true
    action.weight = 0
    actions[key] = action
  }
  actions.idle.weight = 1
  let stride = 0,
    talk = 0,
    clock = Math.abs(m.id ?? m.face ?? 0) * 0.31
  const local = new T.Matrix4(),
    v = new T.Vector3()
  return (dt, speaking) => {
    const friend = m.kind === 'friend',
      player = m.kind === 'player',
      spell = friend || m.ranged || m.firing || (player && m.cast > 0)
    const duration = m.boss ? 0.78 : m.ranged ? 0.72 : 0.52
    const active = m.swing > 0 || (player && m.cast > 0)
    const wind = m.wind > 0
    const speed = m.moving / (m.boss ? 2 : 1)
    const dead = m.hp <= 0
    const phase = 1 - clamp(m.wind / duration, 0, 1)
    const key = dead
      ? 'death'
      : wind
        ? spell
          ? 'prepare'
          : 'attack'
        : active
          ? spell
            ? 'cast'
            : 'attack'
          : m.hurt > 0
            ? 'hit'
            : m.shield
              ? 'guard'
              : speed > 0.1
                ? speed > 2.9
                  ? 'run'
                  : 'walk'
                : speaking
                  ? 'talk'
                  : !friend && m.awake && !m.ranged
                    ? 'guard'
                    : 'idle'
    const amount = 1 - Math.exp(-dt * (dead || wind || active || m.hurt > 0 ? 24 : 10))
    clock += dt
    if (key === 'talk') talk += dt
    const reverse = player && m.travel != null && Math.cos(m.travel - m.yaw) < -0.5
    stride = (stride + 1 + ((reverse ? -1 : 1) * (speed * dt)) / (speed > 2.9 ? 2.75 : 1.63)) % 1
    for (const [id, action] of Object.entries(actions)) {
      action.weight = T.MathUtils.lerp(action.weight, Number(id === key), amount)
      action.enabled = action.weight > 0.0001
      if (!action.enabled) continue
      const length = clips[id].duration
      if (id === 'walk' || id === 'run') action.time = (stride % 1) * length
      else if (id === 'idle' || id === 'guard' || id === 'talk')
        action.time = (id === 'talk' ? talk : clock) % length
      else if (id === key) {
        const u =
          id === 'death'
            ? 1 - m.fall / 1.12
            : id === 'prepare'
              ? phase
              : id === 'hit'
                ? 1 - m.hurt / 0.33
                : id === 'cast'
                  ? player
                    ? 1 - m.cast / 0.46
                    : 1 - m.swing / (friend ? 0.48 : 0.38)
                  : wind
                    ? 0.273 * phase
                    : 0.273 + 0.727 * (1 - m.swing / 0.38)
        action.time = clamp(u, 0, 1) * length
      }
    }
    for (const [bone, q] of originals) bone.quaternion.copy(q)
    mixer.update(0)
    for (const [bone, q] of originals) q.copy(bone.quaternion)
    if (m.y > 0 && !dead) {
      const rise = clamp(m.y / 0.68, 0, 1)
      bones.thigh_l.rotateX(-0.42 * rise)
      bones.calf_l.rotateX(0.68 * rise)
      bones.calf_r.rotateX(0.33 * rise)
    }
    // Compensate for the difference between the mannequin's legs and the actors'.
    root.position.y = 0
    root.updateWorldMatrix(true, true)
    if (!dead) {
      local.copy(root.matrixWorld).invert()
      let bottom = Infinity
      for (const [bone, point] of sole) {
        v.copy(point).applyMatrix4(bone.matrixWorld).applyMatrix4(local)
        bottom = Math.min(bottom, v.y)
      }
      let shift = 0
      if (slopes && !(m.y > 0)) {
        const heights = shadows.map(({ foot }) => {
          foot.getWorldPosition(sample)
          return floor() - ground(region, m.x, m.z)
        })
        shift = Math.min(...heights)
        shadows.forEach(({ side, foot }, i) => {
          const rise = heights[i] - shift
          if (rise > 0.002) bendLeg(bones['thigh_' + side], bones['calf_' + side], foot, rise)
        })
      }
      root.position.y = clamp(-bottom + shift / scale, -0.19, 0.16)
      for (const { foot, shade } of shadows) {
        foot.getWorldPosition(sample)
        const y = floor()
        shade.position.set(sample.x - m.x, y - ground(region, m.x, m.z) + 0.025, sample.z - m.z)
        shade.material.opacity = clamp(1.15 - ((sample.y - y) * 4) / scale, 0, 0.85)
      }
    }
    for (const { shade } of shadows) shade.visible = !dead && !(m.y > 0)
    root.userData.action = key
  }
}
export function outfit(a, parent, m, id, robe, trim, region) {
  const woman = id === 1 || id === 3,
    enemy = id === 5
  const { man, woman: lady, clips } = a.tex.actors
  const source = woman ? lady : man
  const root = group(parent)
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
  // Inverse bind matrices must be in model space, even on double-sized bosses.
  list[0].updateMatrixWorld(true)
  const skeleton = new T.Skeleton(list)
  const { points, joints, weights } = source
  // Remove covered upper thighs to keep the robe opaque through long strides.
  const indices = []
  for (let k = 0; k < source.indices.length; k += 3) {
    const tri = source.indices.slice(k, k + 3)
    if (
      !tri.every(
        (i) => points[3 * i + 1] > (enemy ? 0.72 : woman ? 0.52 : 0.63) && points[3 * i + 1] < 1.01,
      )
    )
      indices.push(...tri)
  }
  const uv = [],
    colors = [],
    leather = '#412a22',
    dark = enemy ? '#221c29' : '#302938'
  const palette = [robe, leather, dark, enemy ? '#4d525e' : robe].map((s) =>
    new T.Color(s).multiplyScalar(2.45),
  )
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i],
      y = points[i + 1],
      z = points[i + 2],
      arm = Math.abs(x)
    const index = y < 0.43 || arm > (woman ? 0.54 : 0.59) ? 1 : y < 0.95 ? 2 : arm > 0.23 ? 3 : 0
    colors.push(...palette[index].toArray())
    uv.push(0.5 + x * 0.46 + z * 0.42, y * 0.54)
  }
  skin(
    root,
    skeleton,
    points,
    joints,
    weights,
    indices,
    uv,
    new T.MeshPhongMaterial({
      vertexColors: true,
      map: a.tex.armor[0],
      shininess: 8,
      specular: 0x121016,
    }),
    colors,
  )
  // Tailor the tunic in the same bind pose as the underlying body. Each ring
  // has its own widths, depth, overlap, pleating and spinal or leg weights.
  const fabric = a.mat(robe).clone(),
    gold = a.mat(trim).clone(),
    belt = a.mat('#38251f').clone()
  const lining = a.mat(['#65252a', '#295876', '#452c25', '#c39a64', '#426586', '#511924'][id]).clone()
  for (const mat of [fabric, gold, belt, lining]) mat.side = T.DoubleSide
  const waist = woman ? 1.016 : 1.04
  const offset = woman ? -0.035 : 0
  const width = woman ? 0.88 : 1
  const joint = (name) => list.indexOf(bones[name])
  function sew(mat, rows, arc = PI, centre = 0, pleat = 0.005) {
    const xyz = [],
      idx = [],
      uv = [],
      ji = [],
      wt = []
    const N = arc < 1 ? 12 : 56
    for (let r = 0; r < rows.length; r++) {
      const [y, w, d, z = 0, drop = 0] = rows[r]
      for (let i = 0; i <= N; i++) {
        const u = i / N,
          ang = centre + (u * 2 - 1) * arc,
          x = Math.sin(ang),
          front = Math.cos(ang)
        const folds = pleat * (Math.cos(ang * 13 + y * 2) + 0.45 * Math.cos(ang * 23 - y * 3))
        const h = y + offset - drop * (front * front + 0.09 * Math.cos(ang * 8))
        xyz.push(x * (w * width + folds), h, z + front * (d + folds))
        uv.push(u, (y - 0.3) * 0.7)
        const side = x > 0 ? 'l' : 'r'
        const controls = [
          [0.48, 'thigh_' + side],
          [0.96, 'pelvis'],
          [1.09, 'spine_01'],
          [1.23, 'spine_02'],
          [1.4, 'spine_03'],
          [1.65, 'neck_01'],
        ]
        const j = Math.max(
          1,
          controls.findIndex(([height]) => height >= y),
        )
        const [y0, b0] = controls[j - 1],
          [y1, b1] = controls[j]
        const f = clamp((y - y0) / (y1 - y0), 0, 1)
        if (j === 1) {
          const left = clamp(0.5 + x * 0.82, 0, 1)
          ji.push(joint('thigh_l'), joint('thigh_r'), joint('pelvis'), 0)
          wt.push(left * (1 - f), (1 - left) * (1 - f), f, 0)
        } else {
          ji.push(joint(b0), joint(b1), 0, 0)
          wt.push(1 - f, f, 0, 0)
        }
        const k = r * (N + 1) + i
        if (i && r) idx.push(k - N - 2, k - N - 1, k, k - N - 2, k, k - 1)
      }
    }
    return skin(root, skeleton, xyz, ji, wt, idx, uv, mat)
  }
  const hem = enemy ? 0.685 : woman ? 0.49 : 0.59
  sew(
    fabric,
    [
      [hem, 0.309, 0.252, -0.025],
      [0.82, 0.27, 0.213, -0.036],
      [0.97, 0.226, 0.178, -0.027],
      [1.055, 0.187, 0.15, -0.016],
      [1.19, 0.19, 0.146, -0.009],
      [1.33, 0.232, 0.178, -0.012],
      [1.437, 0.251, 0.169, -0.027],
      [1.5, 0.201, 0.128, -0.033],
      [1.55, 0.105, 0.106, -0.037],
    ],
    PI,
    0,
    0.009,
  )
  sew(
    gold,
    [
      [hem + 0.016, 0.313, 0.256, -0.025],
      [hem + 0.028, 0.313, 0.256, -0.025],
    ],
    PI,
    0,
    0.009,
  )
  sew(
    lining,
    [
      [hem - 0.066, 0.332, 0.28, -0.022, 0.021],
      [0.85, 0.29, 0.239, -0.03],
      [1.027, 0.209, 0.17, -0.015],
    ],
    0.39,
    0,
    0.006,
  )
  sew(
    belt,
    [
      [1.003, 0.221, 0.182, -0.018],
      [1.076, 0.208, 0.17, -0.014],
    ],
    PI,
    0,
    0,
  )
  for (const y of [1.006, 1.062])
    sew(
      gold,
      [
        [y, 0.224, 0.185, -0.016],
        [y + 0.007, 0.224, 0.185, -0.016],
      ],
      PI,
      0,
      0,
    )
  // A layered shoulder mantle and a draped cowl with a raised brass selvedge.
  for (const [y, s] of [
    [1.436, 1],
    [1.49, 0.83],
  ]) {
    const drop = 0.108 * s
    sew(
      fabric,
      [
        [y, 0.302 * s, 0.218 * s, -0.024, drop],
        [y + 0.052, 0.27 * s, 0.193 * s, -0.024, drop * 0.82],
        [1.552, 0.159, 0.15, -0.03, 0.039],
        [1.555, 0.115, 0.112, -0.03],
      ],
      PI,
      0,
      0.008,
    )
    sew(
      gold,
      [
        [y, 0.306 * s, 0.221 * s, -0.024, drop],
        [y + 0.009, 0.304 * s, 0.22 * s, -0.024, drop],
      ],
      PI,
      0,
      0.008,
    )
  }
  sew(
    fabric,
    [
      [1.482, 0.193, 0.165, -0.027, 0.045],
      [1.536, 0.177, 0.157, -0.031, 0.05],
      [1.572, 0.128, 0.132, -0.026, 0.026],
      [1.606, 0.11, 0.102, -0.028, 0.015],
    ],
    PI,
    0,
    0.004,
  )
  sew(
    lining,
    [
      [1.478, 0.196, 0.169, -0.027, 0.045],
      [1.499, 0.196, 0.173, -0.027, 0.045],
      [1.545, 0.166, 0.163, -0.029, 0.045],
      [1.568, 0.143, 0.144, -0.025, 0.046],
    ],
    PI,
    0,
    0.006,
  )
  sew(
    gold,
    [
      [1.539, 0.176, 0.168, -0.029, 0.045],
      [1.545, 0.173, 0.167, -0.029, 0.045],
    ],
    PI,
    0,
    0.006,
  )
  // Merge sections sharing the same skin and material to limit draw calls.
  for (const mat of [gold, fabric, lining]) {
    const parts = root.children.filter((o) => o.material === mat)
    const combined = mergeGeometries(parts.map((o) => o.geometry))
    for (const part of parts) {
      root.remove(part)
      part.geometry.dispose()
    }
    const mesh = new T.SkinnedMesh(combined, mat)
    mesh.bind(skeleton, new T.Matrix4())
    mesh.castShadow = mesh.receiveShadow = true
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1.85)
    root.add(mesh)
  }
  function mount(name, x, y, z) {
    const bone = bones[name],
      o = group(bone)
    o.position.set(x, y, z).applyMatrix4(bone.matrixWorld.clone().invert())
    o.quaternion.copy(new T.Quaternion().setFromRotationMatrix(bone.matrixWorld)).invert()
    return o
  }
  const mesh = a.mesh.bind(a)
  const buckle = mount('spine_01', 0, waist, 0.17)
  mesh(buckle, 'box', trim, 0, 0, 0, 0.096, 0.068, 0.017)
  mesh(buckle, 'box', dark, 0, 0, 0.011, 0.071, 0.049, 0.008)
  mesh(buckle, 'diamond', trim, 0, 0, 0.02, 0.023, 0.023, 0.009)
  const pin = mount('spine_03', 0, 1.39 + offset, 0.193)
  pin.name = 'Broche'
  mesh(pin, 'ball', trim, 0, 0, 0, 0.045, 0.053, 0.013)
  mesh(pin, 'diamond', enemy ? '!#ff571d' : '!#82cbd2', 0, 0, 0.013, 0.024, 0.033, 0.012)
  for (const sign of [-1, 1]) {
    const side = sign === 1 ? 'l' : 'r'
    const foot = mount('foot_' + side, sign * 0.113, 0.048, -0.001)
    mesh(foot, 'ball', '#38251f', 0, 0, 0, 0.065, 0.055, 0.148)
    mesh(foot, 'ball', '#201b20', 0, -0.032, 0, 0.069, 0.021, 0.151)
    const cuff = mount(
      'lowerarm_' + side,
      sign * (woman ? 0.525 : 0.589),
      1.455 + offset,
      woman ? -0.055 : -0.069,
    )
    cuff.name = 'Braçadeira'
    cuff.rotateZ(PI / 2)
    mesh(cuff, 'rod', '#38251f', 0, 0, 0, 0.061, 0.155, 0.061)
    for (const h of [-0.075, 0.058, 0.074]) mesh(cuff, 'rod', trim, 0, h, 0, 0.064, 0.009, 0.064)
    const boot = mount('calf_' + side, sign * 0.114, 0.397, -0.057)
    mesh(boot, 'rod', '#38251f', 0, 0, 0, 0.092, 0.064, 0.098)
    mesh(boot, 'rod', trim, 0, 0.026, 0, 0.093, 0.009, 0.099)
  }
  const head = mount('Head', 0, 1.718 + (woman ? -0.045 : 0), -0.01)
  const back = mount('spine_03', 0, 1.48 + offset, -0.156)
  const sole = []
  for (const side of ['l', 'r']) {
    for (const [name, z] of [
      ['foot_', -0.119],
      ['ball_', 0.097],
    ]) {
      const b = bones[name + side]
      sole.push([
        b,
        new T.Vector3(side === 'l' ? 0.11 : -0.11, 0, z).applyMatrix4(b.matrixWorld.clone().invert()),
      ])
    }
  }
  const shadows = ['l', 'r'].map((side) => {
    const shade = new T.Mesh(
      new T.PlaneGeometry(0.65, 0.65),
      new T.MeshBasicMaterial({
        color: 0x09050c,
        transparent: true,
        depthWrite: false,
        map: a.tex.light,
      }),
    )
    shade.rotation.x = -PI / 2 + (region.i === 4 ? 0.28 : 0)
    shade.scale.setScalar(m.boss ? 2.03 : 1)
    parent.parent.add(shade)
    return { side, foot: bones['foot_' + side], shade }
  })
  const run = motion(root, m, clips, bones, sole, region, shadows)
  // Keep the lower portion of the same skinned meshes in the eye camera.
  // Bind-pose indices keep moving arms out of the weapon view.
  if (m.kind === 'player') {
    for (const part of root.children.filter((o) => o.isSkinnedMesh)) {
      const geo = part.geometry,
        indices = geo.index.array,
        pos = geo.attributes.position
      const lower = [],
        upper = []
      for (let j = 0; j < indices.length; j += 3) {
        const tri = indices.subarray(j, j + 3)
        const below = tri.every((k) => pos.getY(k) < (part.material === fabric ? 1.46 : 1.14))
        ;(below ? lower : upper).push(...tri)
      }
      indices.set(lower)
      indices.set(upper, lower.length)
      geo.userData.lower = lower.length
    }
  }
  return { run, head, back, bones }
}
