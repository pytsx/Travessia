import * as T from '@travessia/engine/three'
import { vambrace } from './ourivesaria.js'
import { group, PI } from './arte.js'
import { mergeGeometries } from '@travessia/engine/three'
import { clamp, ground } from './mundo.js'
import {
  humanRig, humanHead,
  playerGestures,
  eyeDrawRange,
  upperBody,
  poseLayer,
  Gait,
  MotionMatcher, strides, FlightPose,
  footPlacement,
  clipMixer,
  bodyMesh,
  bindHumanMesh,
  skin,
} from '@travessia/engine/humans'
export { actors } from '@travessia/engine/humans'
function motion(root, m, clips, bones, sole, region, shadows, hands) {
  const match = new MotionMatcher(clips)
  const flight = new FlightPose()
  const gait = new Gait({walkLength:1.45,runLength:2.53,runContact:0.29}),
    feet = footPlacement(bones)
  const upper = upperBody(bones),
    secondary = poseLayer(bones)
  const gestures = m.kind === 'player' && playerGestures(bones, clips)
  const sample = new T.Vector3()
  const scale = m.boss ? 2.03 : 1
  const floor = (x, z) => ground(region, x, z) + (m.support || 0)
  root.userData.gait = gait
  const { actions, mixer, entries } = clipMixer(root, clips)
  actions.idle.weight = 1
  let expression = 1,
    armMotion = 0,
    talk = 0,
    clock = Math.abs(m.id ?? m.face ?? 0) * 0.31
  const local = new T.Matrix4(),
    v = new T.Vector3()
  return (dt, speaking, camera) => {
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
    const gesture = player && (key === 'attack' || key === 'cast' || key === 'guard')
    const walking = key === 'walk' || key === 'run' || (gesture && speed > 0.1)
    const grounded = !dead && (m.grounded ?? !(m.y > 0)) && !(m.dash > 0) && !m.deck
    const reset = gait.update(dt, m, scale, PI - root.parent.rotation.y)
    if (reset) flight.reset()
    const airborne = !dead && !m.deck && (m.grounded === false || (m.grounded == null && m.y > 0.01))
    const flightState = flight.update(dt, { ...m, grounded: !airborne }, !!clips.jump && !dead)
    if (reset || !grounded) feet.reset()
    if (reset || (!walking && !dead) || (dead && m.fall >= 1.12)) secondary.reset()
    match.update(gait, dt, reset, airborne)
    for (const [id, action] of entries) {
      const base = walking
        ? id === 'idle' ? 1-gait.move : (match.weights[id] || 0)*gait.move
        : Number(id === (gesture ? 'idle' : key))
      const target = id === 'jump' ? flightState.jump : id === 'land' ? flightState.land : base * (1 - flightState.blend)
      action.weight = T.MathUtils.lerp(action.weight, target, amount)
      action.enabled = action.weight > 0.0001
      if (!action.enabled) continue
      const length = clips[id].duration
      if (id === 'jump') action.time = flightState.phase * length
      else if (id === 'land') action.time = Math.min(length, flightState.elapsed)
      else if (strides.includes(id)) action.time = gait.phase * length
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
                  ? 1 - m.swing / (friend ? 0.48 : 0.38)
                  : wind
                    ? 0.273 * phase
                    : 0.273 + 0.727 * (1 - m.swing / 0.38)
        action.time = clamp(u, 0, 1) * length
      }
    }
    upper.restore()
    feet.restore()
    mixer.update(0)
    feet.save()
    upper.save()
    if (!player && !dead) {
      const free = strides.reduce((sum, id) => sum + actions[id].weight, actions.idle.weight)
      upper.relax((0.68 - 0.24 * gait.run) * Math.min(1, free), actions.idle.weight)
    }
    // Compensate for the difference between the mannequin's legs and the actors'.
    root.position.y = 0
    if (grounded) feet.balance(gait, walking ? 1 : 0.25)
    root.updateWorldMatrix(true, false)
    bones.ball_l.updateWorldMatrix(true, false)
    bones.ball_r.updateWorldMatrix(true, false)
    if (!dead && !airborne) {
      local.copy(root.matrixWorld).invert()
      let bottom = Infinity
      for (const [bone, point] of sole) {
        v.copy(point).applyMatrix4(bone.matrixWorld).applyMatrix4(local)
        bottom = Math.min(bottom, v.y)
      }
      const base = floor(m.x, m.z)
      let drop = 0
      if (grounded)
        for (const { foot } of shadows) {
          sample.setFromMatrixPosition(foot.matrixWorld)
          drop = Math.min(drop, (floor(sample.x, sample.z) - base) / scale)
        }
      // Preserve the airborne part of the running clip.
      root.position.y = clamp(-Math.min(bottom, 0.16 - 0.14 * gait.run) + drop - 0.038, -0.19, 0.16)
      if (grounded) {
        feet.place(floor, gait, { scale, clearance: 0.005, dt })
        if (walking) {
          const heading = m.travel ?? m.yaw ?? 0
          const ahead = floor(m.x + 0.55 * Math.sin(heading), m.z - 0.55 * Math.cos(heading))
          secondary.climb(dt, Math.max((ahead - base) / scale, m.stepRise || 0), gait)
        }
        for (const [i, { shade, foot }] of shadows.entries()) {
          const { point } = feet.legs[i]
          sample.setFromMatrixPosition(foot.matrixWorld)
          shade.position.set(point.x - m.x, point.y - base + 0.025, point.z - m.z)
          shade.material.opacity = clamp(1.15 - ((sample.y - point.y) * 4) / scale, 0, 0.85)
        }
      }
    }
    for (const { shade } of shadows) shade.visible = grounded
    if (!dead) {
      const strength = wind || active || m.hurt > 0 ? 0.24 : speaking ? 0.68 : 1
      expression += amount * (strength - expression)
      armMotion += amount * (Number(walking || key === 'idle') - armMotion)
      upper.look(
        dt,
        PI - root.parent.rotation.y - (m.lookYaw ?? m.yaw ?? PI),
        m.lookPitch ?? m.pitch ?? 0,
        expression,
      )
      if (armMotion > 0.001) upper.sway(clock, gait, armMotion)
      if (player) {
        gestures(dt, gait, {
          camera,
          armed: !m.equipped || m.equipped === 'sword',
          magic: !!m.equipped && m.equipped !== 'sword',
          charge: m.charge || 0,
          swap: (m.switchTime || 0) / 0.24,
          guard: !!m.shield,
          attackPhase: m.swing > 0 ? 1 - m.swing / (m.swingDuration || 0.39) : 0,
          castPhase: m.cast > 0 ? 1 - m.cast / (m.castDuration || 0.46) : 0,
          pitch: m.pitch,
          yaw: PI - root.parent.rotation.y - (m.yaw ?? PI),
        })
      }
      if (!player || !m.equipped || m.equipped === 'sword') hands.pose(upper)
    }
    if (dead) secondary.fall(dt, floor, T.MathUtils.smoothstep(1 - m.fall / 1.12, 0.08, 0.7), scale)
    root.userData.action = key
  }
}
export function outfit(a, parent, m, id, robe, trim, region) {
  const woman = id === 1 || id === 3,
    enemy = id === 5
  const { man, woman: lady, clips } = a.tex.actors
  const source = woman ? lady : man
  const rig = humanRig(parent, source)
  const { root, list, bones, skeleton, mount, hands } = rig
  const dark = enemy ? '#221c29' : '#302938'
  const waist = woman ? 1.016 : 1.04
  const offset = woman ? -0.035 : 0
  // Only enemies have immutable draw ranges. Keep skeletons and cloth per actor.
  const cache = (a.skinsByRobe ??= new Map())
  const saved = enemy && cache.get(robe)
  if (saved) {
    for (const part of saved) bindHumanMesh(root, skeleton, part)
  } else {
    const palette = [robe, '#412a22', dark, enemy ? '#4d525e' : robe].map((c) =>
      new T.Color(c).multiplyScalar(2.45),
    )
    const body = bodyMesh(root, skeleton, source, {
      map: a.tex.armor[0],
      omit: (x, y) => y > (enemy ? 0.72 : woman ? 0.52 : 0.63) && y < 1.01,
      color: (x, y) =>
        palette[
          y < 0.43 || Math.abs(x) > (woman ? 0.54 : 0.59)
            ? 1
            : y < 0.95
              ? 2
              : Math.abs(x) > 0.23
                ? 3
                : 0
        ],
    })
    // Crop only the underlying neck and head. Keep complete garment rings
    // and sleeves when the eye camera looks down over the shoulders.
    if (m.kind === 'player') body.geometry.userData.lower = eyeDrawRange(body, 1.52 + offset).body

    // Tailor the tunic in the same bind pose as the underlying body.
    const fabric = a.mat(robe).clone()
    const gold = a.mat(trim).clone(),
      belt = a.mat('#38251f').clone()
    const lining = a
      .mat(['#65252a', '#295876', '#452c25', '#c39a64', '#426586', '#511924'][id])
      .clone()
    for (const mat of [fabric, gold, belt, lining]) mat.side = T.DoubleSide
    const width = woman ? 0.88 : 1
    const joint = (name) => list.indexOf(bones[name])
    function sew(mat, rows, arc = PI, centre = 0, pleat = 0.005, closeTop = false) {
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
            // The mantle rests on the shoulders. Keep it out of the neck's
            // nod as the player looks down through the collar.
            [1.65, m.kind === 'player' ? 'spine_03' : 'neck_01'],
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
      if (closeTop) {
        // The eye pass hides the head. Line the inside of the collar so a
        // stride cannot expose the hollow mesh through the neck opening.
        const center = xyz.length / 3
        const [y, , , z] = rows.at(-1)
        xyz.push(0, y + offset - 0.031, z)
        uv.push(0.5, (y - 0.3) * 0.7)
        ji.push(joint('spine_03'), 0, 0, 0)
        wt.push(1, 0, 0, 0)
        for (let i = center - N - 1; i < center - 1; i++) idx.push(i, i + 1, center)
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
      m.kind === 'player',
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
    if (enemy)
      cache.set(
        robe,
        root.children.filter((o) => o.isSkinnedMesh),
      )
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
    if (m.kind === 'player') vambrace(a, bones['lowerarm_' + side], bones['hand_' + side], side)
    else {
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
    }
    const boot = mount('calf_' + side, sign * 0.114, 0.397, -0.057)
    mesh(boot, 'rod', '#38251f', 0, 0, 0, 0.092, 0.064, 0.098)
    mesh(boot, 'rod', trim, 0, 0.026, 0, 0.093, 0.009, 0.099)
  }
  const hair = [0x33221c,0x673918,0xa59482,0x311b18,0xdbccab][id]
  const features=enemy?null:humanHead(rig,source,hair)
  const head=features?.head ?? mount('Head',0,1.718,-0.01)
  if(features) {
    const tone=new T.Color(woman?0xd7a17d:0xc58b66)
    const face=bodyMesh(root,skeleton,source,{
      fullHead:true, hair:new T.Color(hair), omit:(x,y)=>y<=source.headCut, color:()=>tone
    })
    // Complement the body's triangle cut exactly, without overlapping the seam.
    const indices=[]
    for(let i=0;i<source.indices.length;i+=3) {
      const tri=source.indices.slice(i,i+3)
      if(tri.every(j=>source.points[3*j+1]>source.headCut)) indices.push(...tri)
    }
    face.geometry.setIndex(indices)
    features.face=face
    const position=face.geometry.attributes.position
    const delta=new Float32Array(position.count*3)
    const eyeY=source.eyes[0][1]
    for(let i=0;i<position.count;i++){
      const down=eyeY-position.getY(i)
      const weight=T.MathUtils.smoothstep(down,0.033,0.065)*
        T.MathUtils.smoothstep(position.getZ(i),0.015,0.065)
      delta[3*i+1]=-0.009*weight
    }
    face.geometry.morphTargetsRelative=true
    face.geometry.morphAttributes.position=[new T.BufferAttribute(delta,3)]
    face.updateMorphTargets()
    const blink=features.animate
    features.animate=(time,jaw=0)=>{
      blink(time)
      face.morphTargetInfluences[0]=clamp(jaw,0,1)
    }
  }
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
        new T.Vector3(side === 'l' ? 0.11 : -0.11, 0, z).applyMatrix4(
          b.matrixWorld.clone().invert(),
        ),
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
  const run = motion(root, m, clips, bones, sole, region, shadows, hands)
  return { run(dt,talk,camera) {
    if(features) features.face.visible=features.detail.visible=!camera
    run(dt,talk,camera)
  }, head, back, bones, hands, animateFace:features?.animate }
}
