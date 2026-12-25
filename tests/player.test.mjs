import test from 'node:test'
import assert from 'node:assert/strict'
import {
  controller,
  stick,
  PlayerView,
  locomotion,
  focus,
  supportHeight,
  Mount,
  moveBody,
} from '@travessia/engine'
test('Órbita conserva o rumo e retorna pelo menor arco. Mira desacelera o olhar e troca o ombro', () => {
  const rig = new PlayerView(),
    p = { yaw: 7, pitch: 0 }
  rig.update(0.016, true, false)
  rig.look(p, 2 * Math.PI + 0.4, 2)
  assert.equal(p.yaw, 7)
  assert.equal(p.pitch, 0)
  assert.equal(rig.pitch, 1.49)
  rig.side = -1
  rig.update(0.016, false, true)
  assert.ok(rig.yaw > 0 && rig.yaw < 0.4)
  rig.look(p, 1, 0)
  assert.equal(p.yaw, 7.46)
  rig.update(1, false, true)
  assert.ok(rig.shoulder < -0.99 && rig.distance(0) < 1.8)
})
test('Frenagem, peso e aceleração contínua', () => {
  const p = { vx: 0, vz: 0, yaw: 0 },
    q = { ...p }
  locomotion(p, 0, 1, 6, 0.1)
  locomotion(q, 0, 1, 6, 0.1, { weight: 2 })
  assert.ok(q.vz > p.vz && p.vz > -6)
  locomotion(p, 0, 0, 6, 0.6)
  assert.equal(p.vz, 0)
})
test('Degrau baixo sustenta o corpo, obstáculo alto bloqueia', () => {
  const p = { x: 0, z: 0, r: 0.3, stepHeight: 0.42 },
    o = { x: 1, z: 0, r: 0.4, stepHeight: 0.33 }
  moveBody([o], p, 1, 0, { x: 10, z: 10 })
  assert.equal(supportHeight([o], p), 0.33)
  o.stepHeight = 0.55
  p.x = 0
  moveBody([o], p, 1, 0, { x: 10, z: 10 })
  assert.ok(p.x < 0.4)
})
test('Foco direcional e saída segura de veículo', () => {
  const p = { x: 0, z: 0, yaw: 0, r: 0.3 },
    a = { x: 0, z: 1 },
    b = { x: 0, z: -2 }
  assert.equal(focus(p, [a, b]), b)
  const ride = new Mount(a)
  assert.ok(ride.enter(p))
  assert.equal(ride.leave([b], [{ ...b, r: 1 }]), false)
  assert.equal(ride.rider, p)
  assert.ok(ride.leave([b], []))
  assert.equal(p.z, -2)
})
test('Controle padrão preserva curso analógico, solta botões ao desconectar e respeita vibração', () => {
  const pad = controller(),
    calls = []
  assert.deepEqual(stick(0.05, 0.05), [0, 0])
  const d = {
    connected: true,
    mapping: 'standard',
    axes: [0.6, 0, 0, 0.7],
    buttons: [{ pressed: true }],
    vibrationActuator: { playEffect: (...args) => calls.push(args) },
  }
  pad.sample([d])
  assert.ok(pad.x > 0 && pad.x < 1 && pad.tilt < 0 && pad.pressed(0))
  pad.pulse()
  pad.config.vibration = false
  pad.config.invert = true
  pad.sample([d])
  pad.pulse()
  assert.ok(!pad.pressed(0) && pad.down(0) && pad.tilt > 0)
  assert.equal(calls.length, 1)
  pad.sample([])
  assert.equal(pad.x, 0)
  assert.equal(pad.down(0), false)
})
