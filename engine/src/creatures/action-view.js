import { presentationCurve } from '../timed-sequence.js'

// Registration for actionRegistry (#207). No import of an unmerged module.
// One existing presentation lane per mask. The composer owns conflicts.
export const animalCapability = {
  id: 'animal-focus',
  kind: 'movement',
  version: 1,
  params: { target: 'target', intensity: 'intensity' },
  validate(t) {
    if (!t.mask.length || t.mask.some((k) => !['gaze', 'shift'].includes(k)))
      throw new RangeError('Animal mask')
  },
  lanes: (t) => t.mask.map((k) => 'animal-' + k),
}

// #208 present(meta) -> open() -> lease. A host authorizes actor, target,
// mask and priority together and supplies a scoped presentation sink. No
// direct bone write, target lookup, movement, time advancement or host port.
export function animalPresentation({ authorize, acquire }) {
  return (meta) => {
    const tracks = meta.tracks.map((t) => {
      if (t.use !== animalCapability.id || t.version !== 1) throw new RangeError('Animal capability')
      animalCapability.validate(t)
      const intent = Object.freeze({
        actor: meta.inputs.actor,
        target: t.params.target,
        capability: t.use,
        mask: Object.freeze([...t.mask]),
        priority: t.priority,
        mode: meta.mode,
      })
      const envelope = presentationCurve([
        { at: 0, value: 0 },
        { at: 1, value: t.params.intensity, ease: t.curve },
      ])
      return { t, intent, envelope }
    })
    const permitted = () => tracks.every(({ intent }) => authorize(intent) === true)
    return () => {
      if (!permitted()) return null
      const sink = acquire(meta)
      if (!sink) return null
      let disposed = false
      return {
        sample({ tick, fade, cancelled }) {
          if (disposed || !permitted()) return false
          for (const { t, intent, envelope } of tracks) {
            if (tick < t.start || tick > t.end) continue
            const w =
              tick === t.end
                ? 0
                : t.fade
                  ? Math.min(1, (tick - t.start) / t.fade, (t.end - tick) / t.fade)
                  : 1
            if (sink.write(intent, envelope(w) * fade, cancelled) === false) return false
          }
          return true
        },
        resources: () => (disposed ? 0 : 1),
        pause: (v) => sink.pause?.(v),
        dispose() {
          if (disposed) return
          disposed = true
          sink.release()
        },
      }
    }
  }
}
