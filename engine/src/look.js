import { clamp } from './physics.js'

// Keep the number of turns. Only an angular *difference* between independent
// headings (e.g. an NPC looking at a target) should take the shortest arc.
export function rotateView(view, dx, dy, minPitch = -1.49, maxPitch = 1.49) {
  view.yaw += dx
  view.pitch = clamp(view.pitch + dy, minPitch, maxPitch)
}

// Translate local movement into horizontal world velocity using the player's
// heading, never a tilted, collision-adjusted camera or the animated mesh.
export function moveRelative(body, strafe, forward, speed, response, dt, axis = 1) {
  const scale = speed / Math.max(1, Math.hypot(strafe, forward))
  const s = Math.sin(body.yaw),
    c = Math.cos(body.yaw)
  const blend = 1 - Math.exp(-response * dt)
  body.vx += ((axis * strafe * c + forward * s) * scale - body.vx) * blend
  body.vz += ((strafe * s - axis * forward * c) * scale - body.vz) * blend
}

// Body lag is cosmetic. Never let a fast turn put the body a half-turn behind
// and then make it take the opposite route to catch up with the camera.
export function followHeading(current, target, dt) {
  const lag = (current - target) * Math.exp(-13 * Math.max(0, dt))
  return target + clamp(lag, -Math.PI / 4, Math.PI / 4)
}

const pending = new WeakSet()
export async function capture(canvas) {
  if (document.pointerLockElement === canvas || !canvas.requestPointerLock || pending.has(canvas))
    return
  pending.add(canvas)
  try {
    try {
      await canvas.requestPointerLock({ unadjustedMovement: true })
    } catch (err) {
      if (err?.name === 'NotSupportedError' || err instanceof TypeError)
        await canvas.requestPointerLock()
    }
  } catch {
    // No activation, permission or platform support. Mouse and keys stay live.
  } finally {
    pending.delete(canvas)
  }
}

const radiansPerUnit = 0.0023

// A cursor warp can arrive at any point in a turn, including after focus
// changes. Reject only the suspect axis and never queue a correction for later.
// Several fast samples in the same direction can legitimately cover a screen.
function axisFilter() {
  let last = 0,
    time = -Infinity
  return (delta, now, size) => {
    if (!Number.isFinite(delta) || !delta) return 0
    const previous = now >= time && now - time < 80 ? last : 0
    const base = clamp(size * 0.3, 96, 320)
    const sustained = previous * delta > 0 ? Math.min(640, Math.abs(previous) * 3) : 0
    if (Math.abs(delta) > Math.max(base, sustained)) return 0
    last = delta
    time = now
    return delta
  }
}

export function lookInput(canvas, active, rotate, { edgeTurn = false } = {}) {
  let horizontal, vertical, packet
  const axis = (x, end) => (x < 6 ? -1 : x > end - 7 ? 1 : 0)
  const reset = () => {
    horizontal = axisFilter()
    vertical = axisFilter()
    packet = null
    state.x = state.y = 0
  }
  // Chrome can batch several device samples into a single mousemove on a
  // slow frame. Use its matching pointer packet when available, never both.
  const collect = (event) => {
    if (event.pointerType !== 'mouse' || !event.getCoalescedEvents || !active()) return
    const events = event.getCoalescedEvents()
    packet = events.length > 1 ? { time: event.timeStamp, events } : null
  }
  const sample = (event) => {
    const dx = horizontal(event.movementX, event.timeStamp, innerWidth)
    const dy = vertical(event.movementY, event.timeStamp, innerHeight)
    if (dx || dy) rotate(dx * radiansPerUnit, -dy * radiansPerUnit)
  }
  const move = (event) => {
    const locked = document.pointerLockElement === canvas
    const current = packet
    packet = null
    if (!active() || (!locked && event.target !== canvas)) return
    if (current?.time === event.timeStamp) {
      for (const point of current.events) sample(point)
    } else sample(event)
    if (edgeTurn && !locked) {
      state.x = axis(event.clientX, innerWidth)
      state.y = -axis(event.clientY, innerHeight)
    }
  }
  const state = {
    x: 0,
    y: 0,
    reset,
    dispose() {
      for (const [target, type, fn] of events) target.removeEventListener(type, fn)
      reset()
    },
  }
  const events = [
    [window, 'pointermove', collect],
    [window, 'mousemove', move],
    [window, 'blur', reset],
    [document, 'visibilitychange', reset],
    [document, 'pointerlockchange', reset],
    [canvas, 'mouseleave', reset],
  ]
  reset()
  for (const [target, type, fn] of events) target.addEventListener(type, fn)
  return state
}
