import {
  adjustElevation,
  blocked,
  gravity,
  humanoidBody,
  locomotion,
  moveBody,
  rotateView,
  terrainPace,
} from '@travessia/engine'
import { extent } from './world.js'

const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'])

export function studioPlayer(canvas, { fire, leave, camera }) {
  const keys = new Set()
  let body,
    dragging = false,
    jump = false
  const clear = () => {
    keys.clear()
    jump = false
    dragging = false
  }
  function key(event, pressed) {
    if (!body || !movement.has(event.code)) return
    if (pressed && document.activeElement !== canvas && document.pointerLockElement !== canvas)
      return
    if (event.code === 'Space' && pressed && !event.repeat) jump = true
    if (pressed) keys.add(event.code)
    else keys.delete(event.code)
    if (document.activeElement === canvas) event.preventDefault()
  }
  window.addEventListener('keydown', (event) => {
    if (body && event.code === 'Escape') {
      event.preventDefault()
      leave()
    } else if (body && event.code === 'KeyV' && !event.repeat && document.activeElement === canvas)
      camera()
    else key(event, true)
  })
  window.addEventListener('keyup', (event) => key(event, false))
  window.addEventListener('blur', clear)
  canvas.addEventListener('blur', clear)
  document.addEventListener('pointerlockchange', () => {
    if (body && document.pointerLockElement !== canvas) clear()
  })
  canvas.addEventListener('pointerdown', (event) => {
    if (!body || event.button !== 0) return
    if (document.pointerLockElement === canvas) fire()
    else {
      dragging = true
      canvas.focus()
      canvas.requestPointerLock?.()?.catch(() => {})
    }
  })
  window.addEventListener('pointerup', () => {
    dragging = false
  })
  window.addEventListener('mousemove', (event) => {
    if (body && (dragging || document.pointerLockElement === canvas))
      rotateView(body, event.movementX * 0.0024, -event.movementY * 0.0024)
  })
  return {
    get body() {
      return body
    },
    enter(obstacles) {
      body = Object.assign(humanoidBody({ z: 7, r: 0.36 }), { pitch: -0.04 })
      // The outer strip is clear of authored objects, even in a crowded test.
      if (blocked(obstacles, body, body, body.r)) body.z = 31.5
      canvas.focus()
    },
    exit() {
      body = undefined
      clear()
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    },
    step(dt, sim, field) {
      if (!body) return
      const x = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
      const z = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
      const fast = keys.has('ShiftLeft') || keys.has('ShiftRight')
      const { x: fromX, z: fromZ } = body
      if (!body.y && jump) body.vy = 5.2
      jump = false
      locomotion(body, x, z, (fast ? 6 : 3.2) * terrainPace(body, field, x, z), dt, {
        air: body.y > 0,
      })
      const floor = field.height(body.x, body.z) + body.y
      const obstacles = sim.colliders().filter((o) => floor < o.top && floor + 1.65 > o.bottom)
      moveBody(obstacles, body, body.vx * dt, body.vz * dt, { x: extent, z: extent })
      adjustElevation(body, field, fromX, fromZ)
      gravity(body, dt)
      body.moving = Math.hypot(body.x - fromX, body.z - fromZ) / dt
    },
  }
}
