import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as T from '@travessia/engine/three'
import { PlayerView } from '@travessia/engine'

const tmp = mkdtempSync('.rig-')
let runtime
try {
  const output = join(tmp, 'test.mjs')
  await build({
    stdin: {
      contents:
        "export {poseLayer,upperBody,palmOffset,Gait,footPlacement,humanRig,clipMixer,aquaticActors} from './engine/src/humans.js';export {actors,outfit} from './games/divina-comedia/src/corpo.js'; export {Art} from './games/divina-comedia/src/arte.js'",
      resolveDir: process.cwd(),
    },
    loader: { '.webp': 'empty', '.gz': 'binary' },
    external: ['three', 'three/*'],
    bundle: true,
    format: 'esm',
    outfile: output,
  })
  runtime = await import(pathToFileURL(output))
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
const data = await runtime.actors()
function actor(id, region, player = false) {
  const scene = new T.Group(),
    body = new T.Group()
  scene.add(body)
  const tex = new T.Texture()
  const a = new runtime.Art({
    sky: tex,
    actors: data,
    armor: Array(4).fill(tex),
    tiles: [tex, tex],
    light: tex,
  })
  const m = {
    kind: player ? 'player' : id === 5 ? 'guarda' : 'friend',
    x: 0,
    z: 0,
    hp: 90,
    face: id,
    moving: 0,
    wind: 0,
    swing: 0,
  }
  const { run, bones } = runtime.outfit(a, body, m, id, '#243e56', '@#e3aa53', region)
  const model = body.getObjectByName('Humano')
  function play(state, talking = false) {
    Object.assign(m, state)
    for (let j = 0; j < 15; j++) {
      m.z -= m.moving / 30
      run(1 / 30, talking)
    }
    scene.updateMatrixWorld(true)
    assert.ok(Object.values(bones).every((b) => b.matrixWorld.elements.every(Number.isFinite)))
    return model.userData.action
  }
  return { play, bones, model, body, m, run }
}

test('A guarda de ataque parte dos cantos e só a mão que lança se aproxima da mira', () => {
  for (const id of [0, 1]) {
    const { m, run, bones } = actor(id, { i: 0, height: () => 0 }, true)
    const camera = new T.PerspectiveCamera(73, 16 / 9, 0.045, 365)
    m.pitch = -0.04
    camera.position.set(0, 1.67, 0.01)
    camera.rotation.set(m.pitch, Math.PI, 0, 'YXZ')
    camera.updateMatrixWorld()
    const screen = (joint) => bones[joint].getWorldPosition(new T.Vector3()).project(camera)
    for (let i = 0; i < 60; i++) run(1 / 60, false, camera)
    for (const fov of [58, 92, 73]) {
      camera.fov = fov
      camera.updateProjectionMatrix()
      run(0, false, camera)
      // Em coordenadas normalizadas, os cantos inferiores ficam em (±1, -1).
      for (const [side, sign] of [
        ['l', -1],
        ['r', 1],
      ]) {
        const wrist = screen('hand_' + side)
        const elbow = screen('lowerarm_' + side)
        assert.ok(wrist.x * sign > 0.4 && wrist.x * sign < 0.9)
        assert.ok(wrist.y > -0.9 && wrist.y < -0.4)
        assert.ok(elbow.x * sign > 1 && elbow.y < -1)
        const finger = screen('middle_02_' + side)
        assert.ok(Math.hypot(finger.x - wrist.x, finger.y - wrist.y) > 0.2)
      }
    }
    m.castDuration = 0.33
    m.cast = m.castDuration / 2
    run(1 / 60, false, camera)
    const aim = screen('middle_02_l')
    assert.ok(Math.hypot(aim.x, aim.y) < 0.25)
    assert.ok(screen('lowerarm_l').x < -0.5)
    assert.ok(screen('hand_r').x > 0.45)
  }
})

test('Ao olhar para os pés, os cotovelos continuam abertos durante toda a passada', () => {
  for (const id of [0, 1]) {
    const { m, run, bones } = actor(id, { i: 0, height: () => 0 }, true)
    const view = new PlayerView()
    const camera = new T.PerspectiveCamera(73, 16 / 9, 0.045, 365)
    const at = (name) => bones[name].getWorldPosition(new T.Vector3())
    const dt = 1 / 60
    for (let frame = 0; frame < 330; frame++) {
      m.pitch = -1.49 * Math.min(1, frame / 90)
      m.moving = frame < 120 || frame > 240 ? 0 : 6
      m.z -= m.moving * dt
      camera.position.set(0, 1.67, view.eyeOffset(m.pitch, m.moving, dt))
      camera.rotation.set(m.pitch, Math.PI, 0, 'YXZ')
      camera.updateMatrixWorld()
      run(dt, false, camera)
      for (const side of ['l', 'r']) {
        const sign = side === 'l' ? 1 : -1
        const shoulder = at('upperarm_' + side)
        const elbow = at('lowerarm_' + side)
        const hand = at('hand_' + side)
        // Distância lateral no corpo e inclinação do antebraço na tela.
        assert.ok((elbow.x - shoulder.x) * sign > 0.12)
        elbow.project(camera)
        hand.project(camera)
        assert.ok((hand.x - elbow.x) * sign > 0.12)
        assert.ok(elbow.y < hand.y)
        assert.ok(-hand.x * sign > 0.15 && Math.abs(hand.x) < 1)
        assert.ok(hand.y < 0 && hand.y > -1, JSON.stringify({id,frame,side,hand,elbow}))
      }
    }
  }
})

test('Golpe e lançamento articulam os dois corpos sem esticar o braço nem virar o pulso de repente', () => {
  const camera = new T.PerspectiveCamera()
  for (const id of [0, 1]) {
    for (const [action, side, duration] of [
      ['swing', 'r', 0.39],
      ['cast', 'l', 0.33],
      ['cast', 'l', 0.46],
    ]) {
      const { m, run, bones } = actor(id, { i: 0, height: () => 0 }, true)
      m.castDuration = duration
      const arm = bones['upperarm_' + side],
        elbow = bones['lowerarm_' + side],
        hand = bones['hand_' + side]
      const at = (bone) => bone.getWorldPosition(new T.Vector3())
      const upper = elbow.position.length(),
        lower = hand.position.length()
      for (let i = 0; i < 60; i++) run(1 / 60, false, camera)
      const rest = at(hand)
      const finger = bones.index_02_l.quaternion.clone()
      const reach = []
      for (let frame = 0; frame <= 100; frame++) {
        const previous = at(hand)
        const orientation = hand.getWorldQuaternion(new T.Quaternion())
        m[action] = duration * (1 - frame / 100)
        run(duration / 100, false, camera)
        const wrist = at(hand)
        assert.ok(Math.abs(at(arm).distanceTo(at(elbow)) - upper) < 1e-5)
        assert.ok(Math.abs(at(elbow).distanceTo(wrist) - lower) < 1e-5)
        assert.ok(previous.distanceTo(wrist) < 0.045)
        assert.ok(orientation.angleTo(hand.getWorldQuaternion(new T.Quaternion())) < 0.18)
        reach.push(at(arm).distanceTo(wrist))
        if (action === 'swing' && frame === 60) assert.ok(wrist.x > 0)
        if (action === 'cast' && frame === 50) {
          assert.ok(wrist.z > rest.z + 0.05)
          assert.ok(finger.angleTo(bones.index_02_l.quaternion) > 0.5)
        }
      }
      assert.ok(reach[20] < reach[0] - 0.03)
      assert.ok(reach[50] > reach[20] + 0.09)
      assert.ok(rest.distanceTo(at(hand)) < 0.04)
    }
  }
})

test('A guarda sobe e desce gradualmente sem puxar as mãos para a posição da câmera', () => {
  const { m, run, bones } = actor(0, { i: 0, height: () => 0 }, true)
  const camera = new T.PerspectiveCamera()
  const hand = () => bones.hand_r.getWorldPosition(new T.Vector3())
  for (let i = 0; i < 60; i++) run(1 / 60, false, camera)
  const ready = hand()
  camera.position.set(9, 3, -12)
  camera.updateMatrixWorld()
  run(0, false, camera)
  assert.ok(ready.distanceTo(hand()) < 1e-5)
  m.shield = true
  run(1 / 60, false, camera)
  const first = hand()
  for (let i = 0; i < 18; i++) run(1 / 60, false, camera)
  assert.ok(first.y > ready.y && hand().y > first.y)
  assert.ok(hand().x > ready.x + 0.1)
  m.shield = false
  for (let i = 0; i < 18; i++) run(1 / 60, false, camera)
  assert.ok(hand().distanceTo(ready) < 0.05)
})

test('Trinta e um movimentos terrestres, dois corpos e pesos normalizados', () => {
  assert.equal(Object.keys(data.clips).length, 31)
  for (const rig of [data.man, data.woman]) {
    assert.equal(rig.rig.length, 65)
    assert.ok(rig.joints.every((n) => n >= 0 && n < 65))
    assert.ok(rig.indices.every((n) => n < rig.points.length / 3))
    for (let i = 0; i < rig.weights.length; i += 4)
      assert.ok(Math.abs(1 - rig.weights.slice(i, i + 4).reduce((a, b) => a + b, 0)) < 0.001)
  }
})
test('Os guias articulam mãos e pés, inclusive na subida', () => {
  for (const [id, i] of [
    [0, 4],
    [1, 5],
  ]) {
    const { bones, play, model } = actor(id, i)
    const position = (name) => bones[name].getWorldPosition(new T.Vector3())
    assert.equal(play({}), 'idle')
    const hand = position('hand_r'),
      foot = position('foot_l')
    assert.equal(play({}, true), 'talk')
    assert.ok(hand.distanceTo(position('hand_r')) > 0.1)
    assert.equal(play({ moving: 1.6 }), 'walk')
    assert.ok(foot.distanceTo(position('foot_l')) > 0.06)
    assert.equal(play({ moving: 4 }), 'run')
    assert.equal(play({ moving: 0, swing: 0.37 }), 'cast')
    const mesh = model.children.find((o) => o.isSkinnedMesh)
    assert.ok(mesh.skeleton.bones.includes(bones.hand_r))
  }
})
test('A guarda prepara, golpeia, reage e cai conforme a simulação', () => {
  const { play, bones } = actor(5, 3)
  assert.equal(play({ awake: true }), 'guard')
  assert.equal(play({ wind: 0.31 }), 'attack')
  const hand = bones.hand_r.getWorldPosition(new T.Vector3())
  assert.equal(play({ wind: 0, swing: 0.37 }), 'attack')
  assert.ok(hand.distanceTo(bones.hand_r.getWorldPosition(new T.Vector3())) > 0.36)
  assert.equal(play({ swing: 0, hurt: 0.2 }), 'hit')
  assert.equal(play({ hurt: 0, wind: 0.3, firing: true }), 'prepare')
  assert.equal(play({ wind: 0, swing: 0.22 }), 'cast')
  assert.equal(play({ hp: 0, fall: 0.05 }), 'death')
})

test('Peregrino alterna entre corrida, guarda, lâmina, feitiço e impacto no mesmo esqueleto', () => {
  const { play } = actor(2, { i: 0, height: (x, z) => 0.1 * x + 0.08 * z }, true)
  assert.equal(play({ moving: 4 }), 'run')
  assert.equal(play({ shield: true }), 'guard')
  assert.equal(play({ shield: false, swing: 0.28 }), 'attack')
  assert.equal(play({ swing: 0, cast: 0.22 }), 'cast')
  assert.equal(play({ cast: 0, hurt: 0.2 }), 'hit')
})

test('A passada acompanha a distância, suaviza a frenagem e atravessa a volta de 360 graus', () => {
  const g = new runtime.Gait(),
    m = { x: 0, z: 0, moving: 3, travel: 3.13, yaw: 3.13 }
  const step = () => {
    m.z += m.moving / 60
    g.update(1 / 60, m)
  }
  for (let i = 0; i < 60; i++) step()
  assert.ok(g.weight('run') > 0.4 && g.weight('walk') > 0.4)
  assert.ok(Math.abs(g.weight('idle') + g.weight('run') + g.weight('walk') - 1) < 1e-6)
  m.yaw = m.travel = -3.13
  step()
  assert.ok(Math.abs(g.bank) < 0.03)
  for (let i = 0; i < 10; i++) {
    m.travel = m.yaw += 0.05
    step()
  }
  assert.ok(g.bank > 0.04)
  m.moving = 0
  const phase = g.phase
  step()
  assert.ok(g.weight('walk') > 0)
  assert.ok(Math.abs(g.phase - phase) < 1e-6)
  for (let i = 0; i < 10; i++) step()
  assert.ok(g.lean < 0)
  for (let i = 0; i < 60; i++) step()
  assert.equal(g.weight('idle'), 1)
  assert.ok(Math.abs(g.shift) + Math.abs(g.lean) + Math.abs(g.bank) < 0.001)
  for (let i = 0; i < 12; i++) {
    m.yaw += 0.08
    step()
  }
  assert.ok(g.contact(0) < 0.1)
  m.x = 50
  assert.ok(g.update(1 / 60, m))
})

test('Apoio de calcanhar e ponta na rampa e no piso móvel do Titanic', async () => {
  const ocean = await runtime.aquaticActors()
  for (const seated of [false, true])
    for (const sex of ['man', 'woman']) {
      const pack = seated ? ocean : data
      const parent = new T.Group()
      const { root, bones } = runtime.humanRig(parent, pack[sex])
      const feet = runtime.footPlacement(bones)
      const mixer = runtime.clipMixer(root, pack.clips)
      const frame = new T.Group()
      frame.add(parent)
      parent.position.y = seated ? 0.34 : 0
      const floor = seated ? () => 0.48 : (x, z) => 0.08 + 0.15 * x + 0.12 * z
      let start
      for (let i = 0; i < 30; i++) {
        if (seated) {
          frame.position.set(i, Math.sin(i), -i)
          frame.rotation.set(0.12 * Math.sin(i), i * 0.05, 0.17 * Math.cos(i))
        } else parent.position.x = i * 0.001
        frame.updateMatrixWorld(true)
        feet.restore()
        mixer.pose({ [seated ? 'sit' : 'idle']: 1 }, i / 60)
        feet.save()
        feet.balance({ lean: 0.04, bank: 0.02, shift: 0.008 }, 1)
        feet.place(floor, null, { frame: frame.matrixWorld })
        const inv = frame.matrixWorld.clone().invert()
        const points = feet.legs.flatMap((l) =>
          [l.heel, l.toe].map((v) => v.clone().applyMatrix4(l.foot.matrixWorld).applyMatrix4(inv)),
        )
        start ??= points
        for (const [k, v] of points.entries()) {
          assert.ok(
            Math.abs(v.y - floor(v.x, v.z)) < 0.01,
            JSON.stringify({ seated, sex, i, k, v }),
          )
          assert.ok(
            v.distanceTo(start[k]) < 0.025,
            JSON.stringify({ seated, sex, i, k, v, start: start[k] }),
          )
        }
      }
    }
})

test('O pé de apoio do jogador acompanha uma subida caminhando e correndo', () => {
  const height = (x, z) => 0.08 * x + 0.1 * z
  for (const speed of [1.6, 4.5]) {
    const { body, m, run, bones, model } = actor(2, { i: 0, height }, true)
    const gait = model.userData.gait
    const foot = bones.foot_l
    const sole = new T.Vector3(0.11, 0, 0).applyMatrix4(foot.matrixWorld.clone().invert())
    m.moving = speed
    m.travel = m.yaw = Math.PI
    let prev,
      count = 0,
      maxHeight = 0,
      maxDrift = 0
    for (let i = 0; i < 180; i++) {
      m.z += speed / 60
      body.position.set(0, height(0, m.z), m.z)
      run(1 / 60, false)
      if (i < 45 || gait.contact(0) < 0.99) {
        prev = null
        continue
      }
      const v = sole.clone().applyMatrix4(foot.matrixWorld)
      maxHeight = Math.max(maxHeight, Math.abs(v.y - height(v.x, v.z)))
      if (prev) {
        maxDrift = Math.max(maxDrift, prev.distanceTo(v))
        count++
      }
      prev = v
    }
    assert.ok(count >= 5)
    assert.ok(maxHeight < 0.01)
    assert.ok(maxDrift < 0.002)
  }
})

test('Olhar distribui a rotação entre tórax e cabeça e preserva a pose original', () => {
  for (const source of [data.man, data.woman]) {
    const { root, bones } = runtime.humanRig(new T.Group(), source)
    const upper = runtime.upperBody(bones)
    const axis = new T.Vector3(0, 0, 1)
    const local = axis
      .clone()
      .applyQuaternion(bones.Head.getWorldQuaternion(new T.Quaternion()).invert())
    const gaze = () =>
      local.clone().applyQuaternion(bones.Head.getWorldQuaternion(new T.Quaternion()))
    const start = bones.spine_03.quaternion.clone()
    upper.save()
    upper.look(1 / 60, 0.9, 0.4)
    const first = gaze()
    assert.ok(first.x > 0 && first.y > 0)
    const firstTurn = start.angleTo(bones.spine_03.quaternion)
    for (let i = 0; i < 90; i++) {
      upper.restore()
      upper.look(1 / 60, 0.9, 0.4)
    }
    const direction = gaze()
    assert.ok(direction.x > first.x && direction.y > 0.29)
    assert.ok(start.angleTo(bones.spine_03.quaternion) > firstTurn)
    for (let i = 0; i <= 360; i++) {
      const before = gaze()
      upper.restore()
      upper.look(1 / 60, (i * Math.PI) / 180, 0)
      assert.ok(before.angleTo(gaze()) < 0.31)
    }
    upper.restore()
    assert.ok(gaze().angleTo(axis) < 1e-5)
    assert.ok(root.position.length() === 0)
  }
})

test('A mão fecha conforme o raio do cabo e a soltura restaura as falanges', () => {
  const { bones } = runtime.humanRig(new T.Group(), data.man)
  const upper = runtime.upperBody(bones)
  upper.save()
  for (const side of ['l', 'r']) {
    const finger = bones['index_02_' + side]
    const initial = finger.quaternion.clone()
    upper.grip(side, 1, 0.016)
    const narrow = finger.quaternion.clone()
    upper.restore()
    upper.grip(side, 1, 0.026)
    assert.ok(initial.angleTo(finger.quaternion) < initial.angleTo(narrow))
    assert.ok(initial.angleTo(finger.quaternion) > 1)
    upper.restore()
    assert.ok(initial.equals(finger.quaternion))
  }
})

test('O alcance preserva o comprimento dos braços mesmo com o alvo fora de alcance', () => {
  const { bones } = runtime.humanRig(new T.Group(), data.woman)
  const upper = runtime.upperBody(bones)
  const at = (bone) => bone.getWorldPosition(new T.Vector3())
  for (const side of ['l', 'r']) {
    const shoulder = bones['upperarm_' + side],
      elbow = bones['lowerarm_' + side],
      hand = bones['hand_' + side]
    const length = () => at(shoulder).distanceTo(at(elbow)) + at(elbow).distanceTo(at(hand))
    const before = length()
    const target = at(shoulder).add(new T.Vector3(0, -0.23, 0.25))
    upper.reach(side, target, new T.Quaternion())
    assert.ok(hand.localToWorld(runtime.palmOffset(side)).distanceTo(target) < 0.001)
    upper.reach(side, new T.Vector3(4, 5, 6), new T.Quaternion())
    assert.ok(Math.abs(before - length()) < 0.0001)
  }
})

test('Escalada de degrau eleva apenas o pé em balanço sem alterar a raiz física', () => {
  const parent = new T.Group()
  const { root, bones } = runtime.humanRig(parent, data.man)
  const layer = runtime.poseLayer(bones)
  runtime.clipMixer(root, data.clips).pose({ walk: 1 }, data.clips.walk.duration * 0.75)
  const at = (name) => bones[name].getWorldPosition(new T.Vector3())
  const left = at('foot_l'),
    right = at('foot_r')
  layer.climb(0.1, 0.32, { phase: 0.75, move: 1, contact: (i) => i })
  assert.ok(at('foot_l').y > left.y + 0.08)
  assert.ok(at('foot_r').distanceTo(right) < 0.0001)
  assert.equal(parent.position.length(), 0)
})
test('A queda responde ao piso, preserva comprimentos e pode ser reiniciada', () => {
  for (const source of [data.man, data.woman]) {
    const parent = new T.Group()
    parent.position.set(3, 0, 7)
    const { root, bones } = runtime.humanRig(parent, source)
    const layer = runtime.poseLayer(bones)
    const arm = bones.upperarm_r,
      elbow = bones.lowerarm_r,
      hand = bones.hand_r
    const at = (b) => b.getWorldPosition(new T.Vector3())
    const length = () => at(arm).distanceTo(at(elbow)) + at(elbow).distanceTo(at(hand))
    const mixer = runtime.clipMixer(root, data.clips),
      feet = runtime.footPlacement(bones),
      upper = runtime.upperBody(bones)
    const before = length()
    const trial = (height) => {
      layer.reset()
      for (let i = 0; i < 60; i++) {
        feet.restore()
        upper.restore()
        mixer.pose({ death: 1 }, data.clips.death.duration * 0.93)
        feet.save()
        upper.save()
        layer.fall(1 / 60, () => height, 1)
      }
      assert.ok(Math.abs(length() - before) < 0.0001)
      assert.deepEqual(parent.position.toArray(), [3, 0, 7])
      return at(hand)
    }
    const ground = trial(0),
      raised = trial(0.2)
    assert.ok(raised.y > ground.y + 0.04)
    assert.ok(trial(0).distanceTo(ground) < 1e-5)
  }
})
test('A compensação das ondas é gradual e desaparece no embarque', async () => {
  const water = await runtime.aquaticActors()
  const { root, bones } = runtime.humanRig(new T.Group(), water.woman)
  const layer = runtime.poseLayer(bones)
  runtime.clipMixer(root, water.clips).pose({ swim: 1 }, 0.3)
  const base = bones.neck_01.quaternion.clone()
  layer.swim(1 / 60, 1, 0.3)
  const initial = base.clone().normalize().angleTo(bones.neck_01.quaternion.clone().normalize())
  assert.ok(initial > 0 && initial < 0.05)
  bones.neck_01.quaternion.copy(base)
  layer.swim(1 / 60, 0, 0.3)
  assert.ok(base.equals(bones.neck_01.quaternion))
})

test('A aproximação do degrau é gradual e volta à passada normal sem alterar a simulação', () => {
  const level = { i: 0, height: () => 0 }
  const rigs = [actor(2, level, true), actor(2, level, true)]
  const pitch = ({ bones }) => bones.spine_02.quaternion.clone().normalize()
  const delta = () => pitch(rigs[0]).angleTo(pitch(rigs[1]))
  let peak = 0
  for (let i = 0; i < 90; i++) {
    for (const [j, rig] of rigs.entries()) {
      const { m, body, run } = rig
      Object.assign(m, {
        z: i / 30,
        moving: 2,
        yaw: Math.PI,
        travel: Math.PI,
        stepRise: j && i < 24 ? 0.37 : 0,
        fall: 1.12,
      })
      body.position.z = m.z
      run(1 / 60, false)
      assert.equal(m.z, i / 30)
    }
    peak = Math.max(peak, delta())
  }
  assert.ok(peak > 0.14 && peak < 0.17)
  assert.ok(delta() < 0.002)
})
