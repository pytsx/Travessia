import { clamp } from './physics.js'

export const API_VERSION = 1
/**
 * @typedef {object} Application
 * @property {1} apiVersion
 * @property {(dt:number, now:number)=>boolean} prepare Sample inputs. Return false to pause fixed ticks.
 * @property {(dt:number)=>boolean|void} step Return false to stop the current batch.
 * @property {(dt:number, now:number)=>void} render Present once per frame, including menus.
 * @property {()=>void} [resize]
 * @property {()=>void} [dispose]
 */

// One variable visual frame may include several fixed simulation steps.
// A false result from prepare freezes the simulation, not the presentation.
/** @param {Application} app */
export function createLoop(app) {
  if (app.apiVersion !== API_VERSION) throw new Error('Unsupported engine API')
  for (const key of ['prepare', 'step', 'render'])
    if (typeof app[key] !== 'function') throw new TypeError(key)
  let last = null,
    acc = 0
  const tick = 1 / 60
  return function frame(now) {
    const dt = last === null ? tick : clamp((now - last) / 1000, 0.00001, 0.12)
    last = now
    if (app.prepare(dt, now)) {
      acc += dt
      while (acc >= tick) {
        acc -= tick
        if (app.step(tick) === false) {
          acc = 0
          break
        }
      }
    } else acc = 0
    app.render(dt, now)
  }
}
/** @param {Application} app */
export function mount(app) {
  const frame = createLoop(app)
  let id,
    closed = false
  const onFrame = (now) => {
    if (closed) return
    frame(now)
    if (!closed) id = requestAnimationFrame(onFrame)
  }
  const resize = () => app.resize?.()
  addEventListener('resize', resize)
  id = requestAnimationFrame(onFrame)
  return () => {
    if (closed) return
    closed = true
    cancelAnimationFrame(id)
    removeEventListener('resize', resize)
    app.dispose?.()
  }
}

export function capture(canvas) {
  if (document.pointerLockElement === canvas || !canvas.requestPointerLock) return
  try {
    canvas.requestPointerLock()?.catch(() => {})
  } catch {}
}
export function lookInput(canvas, active, rotate) {
  let lockedAt = -Infinity
  const axis = (x, end) => (x < 6 ? -1 : x > end - 7 ? 1 : 0)
  const reset = () => {
    state.x = state.y = 0
  }
  const changed = () => {
    reset()
    if (document.pointerLockElement === canvas) lockedAt = performance.now()
  }
  const move = (e) => {
    const locked = document.pointerLockElement === canvas
    if (!active() || (!locked && e.target !== canvas)) return
    if (
      performance.now() - lockedAt < 210 &&
      (Math.abs(e.movementY) > innerHeight * 0.32 || Math.abs(e.movementX) > innerWidth * 0.32)
    )
      return
    rotate(e.movementX * 0.0023, -e.movementY * 0.0023)
    state.x = locked ? 0 : axis(e.clientX, innerWidth)
    state.y = locked ? 0 : -axis(e.clientY, innerHeight)
  }
  const state = {
    x: 0,
    y: 0,
    reset,
    dispose() {
      removeEventListener('mousemove', move)
      canvas.removeEventListener('mouseleave', reset)
      document.removeEventListener('pointerlockchange', changed)
    },
  }
  addEventListener('mousemove', move)
  canvas.addEventListener('mouseleave', reset)
  document.addEventListener('pointerlockchange', changed)
  return state
}
