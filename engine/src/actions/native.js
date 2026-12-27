import { fixedStep as dt } from '../core.js'
import { presentationCurve } from '../timed-sequence.js'
import { createCameraTension } from '../camera-tension.js'
import { compileBodyRecipe, bodyCatalog } from '../body-catalog.js'
import { compileHandSequence, createNativeHandCatalog } from '../hand-poses.js'
import { facialCatalog, facialRecipe } from '../facial.js'
import { compileVfx } from '../vfx.js'
import { actionRegistry, check } from './contract.js'

const seconds = (n) => n * dt
const intensity = { intensity: 'intensity' }
const lanes = (t) => (t.params.hand === 'both' ? ['l', 'r'] : [t.params.hand])
const full = (t) => check(!t.mask.length, 'mask ' + t.id)
const names = (values, kind, fn) =>
  Object.keys(values).map((name) => ({
    id: kind + '-' + name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()),
    kind,
    version: 1,
    ...fn(name),
  }))
const name = (t) => t.use.slice(t.kind.length + 1)

function body(tracks) {
  return compileBodyRecipe({
    version: bodyCatalog.version,
    steps: tracks.map((t) => {
      full(t)
      check(t.params.hand !== 'both' && t.curve === 'smooth', 'native body side or curve')
      return {
        action: name(t),
        side: t.params.hand,
        ...(t.params.target ? { target: t.params.target } : {}),
        at: seconds(t.start),
        duration: seconds(t.ticks),
        transition: seconds(t.fade),
        priority: t.priority,
        intensity: t.params.intensity,
      }
    }),
  })
}
function expression(t) {
  check(t.curve === 'smooth', 'native facial curve')
  return facialRecipe({
    version: 1,
    layers: [
      {
        emotion: name(t).replace(/-([a-z])/g, (_, c) => c.toUpperCase()),
        priority: t.priority,
        intensity: t.params.intensity,
        duration: seconds(t.ticks),
        fadeIn: seconds(t.fade),
        fadeOut: seconds(t.fade),
        ...(t.mask.length ? { mask: t.mask } : {}),
      },
    ],
  })
}

// The host owns the prepared actor slot and scene services. This adapter owns only
// handles obtained for this action. No clock, damage or camera heading lives here.
export function nativeActions({ model = 'man', effects = {}, cues = [], ports = [], acquire }) {
  const catalog = createNativeHandCatalog(model)
  const visuals = new Map(
    Object.entries(effects).map(([key, v]) => {
      const effect = compileVfx(v)
      check(
        effect.version === 2 || effect.components.every((c) => !c.socket),
        'use action socket',
      )
      return [key, effect]
    }),
  )
  function hands(tracks, release = 6) {
    return compileHandSequence({
      format: 'travessia.hand-sequence',
      version: 1,
      id: 'composed',
      revision: 1,
      catalogVersion: catalog.version,
      model,
      speed: 1,
      cancel: { release: Math.max(0.04, seconds(release)) },
      poses: {},
      markers: [],
      clips: tracks.map((t) => ({
        id: t.id,
        gesture: name(t),
        hand: t.params.hand,
        start: seconds(t.start),
        duration: seconds(t.ticks),
        priority: t.priority,
        intensity: t.params.intensity,
        curve: t.curve,
        speed: 1,
        fadeIn: seconds(t.fade),
        fadeOut: seconds(t.fade),
        ...(t.mask.length ? { mask: t.mask } : {}),
      })),
    })
  }
  function passive(t) {
    full(t)
    check(!t.fade, 'no fade ' + t.id)
  }
  const registry = actionRegistry([
    ...names(catalog.gestures, 'hand', () => ({
      params: { hand: 'hand', ...intensity },
      lanes,
      validate: (t) => hands([t]),
    })),
    ...names(bodyCatalog.actions, 'body', (id) => {
      const def = bodyCatalog.actions[id]
      return {
        params: { hand: 'hand', ...intensity, ...(def.target === 'required' ? { target: 'target' } : {}) },
        lanes: (t) => [
          'trunk',
          ...(def.limbs === 'both' ? ['l', 'r'] : lanes(t)),
          ...(def.mask.lower.length ? ['legs'] : []),
        ],
        validate: (t) => body([t]),
      }
    }),
    ...names(facialCatalog.poses, 'face', () => ({
      params: intensity,
      lanes: () => ['face'],
      validate: expression,
    })),
    ...names(effects, 'vfx', () => ({ params: { socket: 'socket' }, validate: passive })),
    ...cues.map((cue) => ({
      id: 'audio-' + cue,
      kind: 'audio',
      version: 1,
      params: intensity,
      validate: passive,
    })),
    {
      id: 'camera-tension',
      kind: 'camera',
      version: 1,
      params: intensity,
      lanes: () => ['camera'],
      validate: passive,
    },
    {
      id: 'presentation-progress',
      kind: 'presentation',
      version: 1,
      params: intensity,
      lanes: () => ['progress'],
      validate: passive,
    },
    ...ports.map((id) => ({ id, version: 1, kind: 'port', validate: full })),
  ])
  function present(meta) {
    const { id, tracks, recipe } = meta
    const of = (kind) => tracks.filter((t) => t.kind === kind)
    const posture = of('body').length ? body(of('body')) : null
    const fingers = of('hand').length ? hands(of('hand'), recipe.policy.release) : null
    const faces = of('face').map((t) => [t, expression(t)])
    check(faces.length <= 8, 'face capacity')
    const curves = tracks
      .filter((t) => ['presentation', 'camera'].includes(t.kind))
      .map((t) => [
        t,
        presentationCurve([
          { at: t.start, value: 0 },
          { at: t.end, value: t.params.intensity, ease: t.curve },
        ]),
      ])
    const tension = of('camera').length ? createCameraTension() : null
    const fx = of('vfx'),
      sounds = meta.mode === 'live' ? of('audio') : []
    return () => {
      const slot = acquire(meta)
      if (!slot) return null
      let hand
      try {
        check(
          (!posture || slot.pose) &&
            (!faces.length || slot.face) &&
            (!sounds.length || slot.audio) &&
            (!tension || slot.camera) &&
            (!fx.length || (slot.fx && fx.every((t) => Object.hasOwn(slot.sockets, t.params.socket)))),
          'missing presentation service',
        )
        hand = fingers?.bind(slot.bones, slot.clips)
      } catch (e) {
        slot.release()
        throw e
      }
      // A reserved opposite hand also prevents trunk compensation in the body solver.
      // Only anatomical sides belong in the native gesture and body APIs.
      const sides = (lane) => lane === 'l' || lane === 'r'
      const held = meta.occupied.filter(sides)
      const handles = new Map(),
        expressions = new Map(),
        voices = new Map()
      function silence() {
        for (const emitter of voices.values()) slot.audio.stopEmitter(emitter)
        voices.clear()
      }
      function interrupt() {
        silence()
        for (const key of handles.values()) slot.fx.stop(key)
        handles.clear()
        for (const h of expressions.values()) slot.face.cancel(h)
        expressions.clear()
        if (tension) {
          tension.reset()
          slot.camera(tension.sample())
        }
        if (curves.some(([t]) => t.kind === 'presentation')) slot.progress?.(0)
      }
      return {
        resources: () => 1 + handles.size + voices.size + expressions.size,
        interrupt,
        pause(value) {
          if (value) silence()
          slot.suspend?.(value)
        },
        dispose() {
          try {
            interrupt()
            slot.suspend?.(false)
          } finally {
            slot.release()
          }
        },
        sample({ tick, dt: delta, fade, cancelled, tail }) {
          const elapsed = seconds(tick)
          const current = slot.occupied?.()
          if (current?.some((l) => meta.lanes.includes(l))) return false
          const occupied = current?.length ? [...new Set([...held, ...current.filter(sides)])] : held
          if (posture)
            slot.pose(delta, slot.body, posture, elapsed, { fade, occupied, resolve: slot.resolve })
          else slot.base?.(delta, slot.body)
          hand?.sample(elapsed + tail, { occupied, ...(cancelled ? { cancelAt: elapsed } : {}) })
          if (!cancelled) {
            for (const [t, recipe] of faces) {
              if (tick === t.start) expressions.set(t, slot.face.play(recipe))
              if (tick === t.end) expressions.delete(t)
            }
            for (const [t, curve] of curves) {
              if (tick < t.start || tick > t.end) continue
              const value = curve(tick)
              if (t.kind === 'camera')
                slot.camera(tension.update(delta, value, { released: tick === t.end }))
              else slot.progress?.(value)
            }
            for (const t of fx) {
              if (tick === t.end) {
                slot.fx.stop(handles.get(t))
                handles.delete(t)
              }
              if (tick === t.start) {
                const key = slot.fx.play(visuals.get(name(t)), {
                  follow: slot.sockets[t.params.socket],
                  ...(visuals.get(name(t)).version === 2 ? { sockets: slot.sockets, values: slot.vfxValues } : {}),
                  seed: recipe.seed,
                })
                if (!key) return false
                handles.set(t, key)
              }
            }
            for (const [i, t] of sounds.entries()) {
              if (tick === t.end && voices.has(t)) {
                slot.audio.stopEmitter(voices.get(t))
                voices.delete(t)
              }
              if (tick === t.start) {
                const emitter = id + ':' + i
                const result = slot.audio.emit({
                  id: emitter,
                  emitter,
                  cue: name(t),
                  at: elapsed,
                  position: slot.body,
                  gain: t.params.intensity,
                })
                if (result.status === 'played') voices.set(t, emitter)
                slot.sound?.(result.status)
              }
            }
          }
          if (faces.length) slot.face.step(delta, { time: elapsed + tail })
          return true
        },
      }
    }
  }
  return Object.freeze({ registry, present })
}
