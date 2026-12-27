import { fixedStep } from '../core.js'
import { PresentationDirector, presentationCurve } from '../timed-sequence.js'
import { actionInputs, bindTracks, check, condition, freeze, int, validId, values } from './contract.js'

// A host session outlives loaded documents. Never restore edges or instances from a recipe.
export function actionRuntime({ registry, session, mode, host, present, limit = 16 }) {
  const live = mode === 'live'
  check(
    validId(session) &&
      ['preview', 'live'].includes(mode) &&
      int(limit, 1, 50) &&
      typeof present === 'function' &&
      (live ? typeof host?.request === 'function' && typeof host?.inspect === 'function' : !host),
    'runtime',
  )
  const active = new Map(),
    edges = new Map()
  let closed = false,
    busy = false
  function atomic(fn) {
    check(!busy, 'recursive dispatch')
    busy = true
    try {
      return fn()
    } finally {
      busy = false
    }
  }
  function start(plan, input, { edge, facts = {}, occupied = [] } = {}) {
    return atomic(() => {
      check(!closed && int(edge, 1, Number.MAX_SAFE_INTEGER), 'edge')
      const inputs = actionInputs(plan, input),
        { actor } = inputs
      const { policy } = plan.recipe
      const readFacts = (f) => values(f, plan.recipe.facts, 'facts')
      const initial = readFacts(facts)
      const tracks = bindTracks(plan, registry, inputs, initial)
      const lanes = [...new Set(tracks.flatMap((t) => t.lanes))]
      const id = session + ':' + actor + ':' + edge
      check(Array.isArray(occupied) && occupied.length <= 48 && occupied.every(validId), 'occupied')
      const meta = freeze({ id, mode, inputs, tracks, lanes, occupied: [...occupied], recipe: plan.recipe })
      const previous = active.get(actor)
      if (edge <= (edges.get(actor) ?? 0) || (!edges.has(actor) && edges.size >= 1024)) return null
      // Prepare is pure, including all combined native validations. No lease yet.
      const open = present(meta)
      check(typeof open === 'function', 'presentation factory')
      edges.set(actor, edge)
      if (
        lanes.some((l) => occupied.includes(l)) ||
        (previous ? policy.concurrency !== 'replace' : active.size >= limit)
      )
        return null
      let tick = 0,
        state = 'running',
        reason = null,
        phase = plan.phases[0],
        tail = null,
        view,
        disposed = false
      const log = []
      const director = new PresentationDirector({
        duration: plan.duration * fixedStep,
        markers: plan.markers,
      })
      const fade = presentationCurve([
        { at: 0, value: 1 },
        { at: 1, value: 0, ease: 'smooth' },
      ])
      function record(type, data = {}) {
        if (log.length === 128) log.shift()
        log.push(Object.freeze({ tick, type, ...data }))
      }
      function inspect() {
        return {
          id,
          state,
          tick,
          phase: phase.id,
          reason,
          disposed,
          events: log.slice(),
          resources: view?.resources?.() ?? 0,
        }
      }
      function end(status) {
        state = status
        director.cancel()
        tail?.cancel()
        active.delete(actor)
        const lease = view
        view = null
        try {
          lease?.dispose()
        } finally {
          record(state, { reason })
        }
      }
      function stop(why, immediate = false) {
        if (!view) return false
        if (state === 'recovering' && !immediate) return false
        if (!reason) {
          reason = why
          record('cancel', { reason })
          director.cancel()
          try {
            view.interrupt?.()
          } catch {
            immediate = true
          }
        }
        if (immediate || !policy.release || state === 'paused') end('cancelled')
        else {
          state = 'recovering'
          tail = new PresentationDirector({ duration: policy.release * fixedStep })
          tail.enqueue(id)
          tail.begin()
        }
        return true
      }
      function guard(fn) {
        try {
          return fn()
        } catch (error) {
          if (view) stop('exception', true)
          throw error
        }
      }
      function frame(dt, feed) {
        if (tail) {
          const f = tail.advance(dt)
          if (
            view.sample({ tick, dt, inputs, fade: fade(f.progress), cancelled: true, tail: f.elapsed }) ===
            false
          ) {
            end('cancelled')
            return
          }
          if (f.done || f.duration - f.elapsed < 1e-9) end('cancelled')
          return
        }
        if (dt) {
          director.advance(dt)
          tick++
        }
        if (tick >= plan.duration) {
          end('finished')
          return
        }
        if (tick === phase.end) phase = plan.phases.find((p) => p.start === tick)
        const facts = feed === undefined ? initial : readFacts(feed)
        const context = Object.freeze({ id, tick, inputs, phase: phase.id, lanes: meta.lanes, facts })
        if (live && host.inspect(context) !== true) {
          stop('unavailable', true)
          return
        }
        if (view.sample({ tick, dt, inputs, fade: 1, cancelled: false, tail: 0, facts }) === false) {
          stop('resource', true)
          return
        }
        for (const m of plan.markers) {
          if (!director.takeMarker(m.id)) continue
          const request = Object.freeze({
            ...context,
            token: id + ':' + m.id,
            marker: m.id,
            port: m.use,
            version: m.version,
          })
          if (!live) {
            record('preview', { marker: m.id })
            continue
          }
          record('request', { marker: m.id, port: m.use, token: request.token })
          const ok = condition(m.when, facts) && host.request(request) === true
          record(ok ? 'accepted' : 'denied', { marker: m.id })
          if (!ok) {
            stop('denied')
            return
          }
        }
      }
      const api = Object.freeze({
        inspect,
        tick(count = 1, feed) {
          check(int(count, 1, 3600), 'step count')
          return atomic(() =>
            guard(() => {
              for (let n = 0; n < count && view && state !== 'paused'; n++)
                frame(fixedStep, typeof feed === 'function' ? feed(tick + 1) : feed)
              return state
            }),
          )
        },
        cancel(why = 'input') {
          check(validId(why), 'reason')
          return atomic(() => stop(why))
        },
        pause() {
          return atomic(() =>
            guard(() => {
              if (state !== 'running') return false
              if (policy.suspend === 'cancel') return stop('suspended', true)
              state = 'paused'
              view.pause?.(true)
              record('pause')
              return true
            }),
          )
        },
        resume() {
          return atomic(() =>
            guard(() => {
              if (state !== 'paused') return false
              state = 'running'
              view.pause?.(false)
              record('resume')
              return true
            }),
          )
        },
        dispose() {
          return atomic(() => {
            if (disposed) return
            disposed = true
            stop('disposed', true)
          })
        },
      })
      // Acquiring an unavailable slot cannot cancel the previous action.
      view = open()
      if (!view) return null
      return guard(() => {
        previous?.replace()
        active.set(actor, { api, replace: () => stop('replaced', true) })
        director.enqueue(id)
        director.begin()
        record('start')
        frame(0, initial)
        return api
      })
    })
  }
  return Object.freeze({
    start,
    get active() {
      return active.size
    },
    reset() {
      check(!busy, 'dispatch')
      for (const { api } of active.values()) api.dispose()
    },
    dispose() {
      check(!busy, 'dispatch')
      closed = true
      for (const { api } of active.values()) api.dispose()
    },
  })
}
