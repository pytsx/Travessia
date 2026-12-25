import test from 'node:test'
import assert from 'node:assert/strict'
import { capture, followHeading, lookInput, rotateView, moveRelative } from '@travessia/engine'

function setup(t, { locked = true, edgeTurn = false } = {}) {
  const canvas = new EventTarget()
  const view = { yaw: 0, pitch: 0 }
  const win = new EventTarget(),
    doc = new EventTarget()
  doc.pointerLockElement = locked ? canvas : null
  Object.assign(globalThis, { window: win, document: doc, innerWidth: 960, innerHeight: 540 })
  const active = { value: true }
  const look = lookInput(
    canvas,
    () => active.value,
    (x, y) => rotateView(view, x, y),
    { edgeTurn },
  )
  t.after(() => {
    look.dispose()
    for (const key of ['window', 'document', 'innerWidth', 'innerHeight']) delete globalThis[key]
  })
  function send(type, props, time = 1000) {
    const e = new Event(type)
    Object.defineProperties(e, { target: { value: canvas }, timeStamp: { value: time } })
    win.dispatchEvent(Object.assign(e, props))
  }
  const move = (x, y = 0, time) =>
    send('mousemove', { movementX: x, movementY: y, clientX: 959, clientY: 0 }, time)
  return { view, look, canvas, move, send, active }
}
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)

for (const locked of [false, true])
  test('Giros completos sem salto, captura ' + locked, (t) => {
    const { move, view, look } = setup(t, { locked })
    for (const direction of [-1, 1]) {
      const start = view.yaw
      for (let i = 0; i < 120; i++) {
        const before = view.yaw
        move((direction * 2 * Math.PI) / (120 * 0.0023), 0, 1000 + i * 10)
        if (i === 99) move(-direction * 960, 540, 1991)
        near(view.yaw - before, (direction * 2 * Math.PI) / 120)
        assert.equal(view.pitch, 0)
      }
      near(view.yaw - start, direction * 2 * Math.PI)
      assert.equal(look.x, 0)
      assert.equal(look.y, 0)
    }
    near(view.yaw, 0)
  })

test('Movimento vertical sobrevive a um salto horizontal e inverter o mouse responde na hora', (t) => {
  const { move, view } = setup(t)
  move(48)
  move(-960, 7)
  move(-48)
  near(view.yaw, 0)
  near(view.pitch, -0.0023 * 7)
  move(3, NaN)
  near(view.yaw, 3 * 0.0023)
  for (let i = 0; i < 15; i++) move(1, 120)
  near(view.pitch, -1.49)
  move(0, -1)
  near(view.pitch, -1.49 + 0.0023)
})

test('Amostras agrupadas preservam um giro rápido sem aplicar o evento agregado duas vezes', (t) => {
  const { send, move, view } = setup(t)
  const samples = Array.from({ length: 16 }, (_, i) => ({
    movementX: 30,
    movementY: 1,
    timeStamp: 985 + i,
  }))
  send('pointermove', { pointerType: 'mouse', getCoalescedEvents: () => samples })
  move(480, 16)
  near(view.yaw, 480 * 0.0023)
  near(view.pitch, -16 * 0.0023)
  move(10)
  near(view.yaw, 490 * 0.0023)
  move(200)
  move(380)
  near(view.yaw, 1070 * 0.0023)
})

test('Pausa, foco, troca de captura e descarte não deixam movimento pendente', (t) => {
  const { active, look, view, move, send } = setup(t, { locked: false, edgeTurn: true })
  move(5)
  assert.equal(look.x, 1)
  window.dispatchEvent(new Event('blur'))
  assert.equal(look.x, 0)
  active.value = false
  move(15)
  active.value = true
  send('pointermove', { pointerType: 'mouse', getCoalescedEvents: () => [{}, {}] })
  document.dispatchEvent(new Event('pointerlockchange'))
  move(10)
  look.dispose()
  move(80)
  near(view.yaw, 15 * 0.0023)
})

test('Captura tenta entrada direta uma vez, com fallback para a captura comum', async (t) => {
  const { canvas } = setup(t, { locked: false })
  const attempts = []
  canvas.requestPointerLock = async (options) => {
    attempts.push(options)
    if (options) throw new DOMException('unsupported', 'NotSupportedError')
  }
  await Promise.all([capture(canvas), capture(canvas)])
  assert.deepEqual(attempts, [{ unadjustedMovement: true }, undefined])
  canvas.requestPointerLock = async () => {
    attempts.push(false)
    throw new DOMException('denied', 'NotAllowedError')
  }
  await capture(canvas)
  assert.equal(attempts.length, 3)
})

test('Corpo segue o giro contínuo mesmo além de meia volta entre quadros', () => {
  for (const sign of [-1, 1]) {
    let angle = 0
    for (let i = 1; i <= 6; i++) {
      const target = sign * i * Math.PI * 1.3
      const next = followHeading(angle, target, 1 / 30)
      assert((next - angle) * sign > 0)
      assert(Math.abs(next - target) <= Math.PI / 4 + 1e-10)
      angle = next
    }
  }
  for (const fps of [30, 60, 144]) {
    let current = 0
    for (let frame = 0; frame < fps; frame++) current = followHeading(current, 0.7, 1 / fps)
    near(current, 0.7 * (1 - Math.exp(-13)))
  }
})

test('Movimento relativo respeita diagonais, entrada analógica e taxas de atualização', () => {
  for (const hz of [30, 60, 144]) {
    for (const [right, forward, expected] of [
      [1, 1, 1],
      [0.5, 0, 0.5],
      [0, -1, 1],
    ]) {
      const body = { yaw: Math.PI / 2 + 16 * Math.PI, vx: 0, vz: 0 }
      for (let i = 0; i < hz; i++) moveRelative(body, right, forward, 5, 12, 1 / hz)
      near(Math.hypot(body.vx, body.vz), expected * 5 * (1 - Math.exp(-12)))
      near(body.vx * right, body.vz * forward)
      assert.ok(body.vx * forward + body.vz * right > 0)
    }
  }
})
