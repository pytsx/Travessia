import { createWorld, fixedStep } from './core.js'

export const API_VERSION = 1
/**
 * @typedef {object} Application
 * @property {1} apiVersion
 * @property {(dt:number, now:number)=>boolean} prepare Sample inputs. Return false to pause fixed ticks.
 * @property {(dt:number)=>boolean|void} [step] Legacy single system.
 * @property {import('./core.js').System[]} [systems] Ordered alternative to step.
 * @property {(dt:number, now:number)=>void} render Present once per frame, including menus.
 * @property {(now:number, playing:boolean)=>void} [sampleFrame] Unclamped animation clock.
 * @property {()=>void} [resize]
 * @property {()=>void} [dispose]
 */

// One variable visual frame may include several fixed simulation steps.
// A false result from prepare freezes the simulation, not the presentation.
/** @param {Application} app */
export function createLoop(app) {
  if (app.apiVersion !== API_VERSION) throw new Error('Unsupported engine API')
  if (typeof app.prepare !== 'function') throw new TypeError('prepare')
  if (app.systems != null && app.step != null) throw new TypeError('Choose step or systems')
  if (app.systems == null && typeof app.step !== 'function') throw new TypeError('step')
  if (typeof app.render !== 'function') throw new TypeError('render')
  const world = createWorld(app.systems ?? [{ step: (dt) => app.step(dt) }])
  let last = null
  function frame(now) {
    if (world.disposed) return
    const dt = last === null ? fixedStep : Math.max(0.00001, Math.min((now - last) / 1000, 0.12))
    last = now
    const playing = app.prepare(dt, now)
    app.sampleFrame?.(now, playing)
    world.pause(!playing)
    world.step(dt)
    if (!world.disposed) app.render(dt, now)
  }
  let disposed = false
  frame.dispose = () => {
    if (disposed) return
    disposed = true
    try {
      world.dispose()
    } finally {
      app.dispose?.()
    }
  }
  return frame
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
    frame.dispose()
  }
}
