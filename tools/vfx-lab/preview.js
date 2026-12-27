import { compileVfx, createVfx, vfxProperties, vfxCatalog } from '@travessia/engine/vfx'

export const previewDescriptor = Object.freeze({
  version: 1,
  format: 'travessia.vfx-set',
  schema: vfxProperties,
  catalog: vfxCatalog,
  events: ['play', 'pause', 'seek', 'cancel', 'reset', 'dispose'],
  quality: [
    { particles: 192, segments: 448, instances: 48 },
    { particles: 512, segments: 1024, instances: 128 },
    { particles: 2048, segments: 4096, instances: 512 },
  ],
})
export function compileSet(d) {
  if (
    !d ||
    d.format !== previewDescriptor.format ||
    d.version !== 1 ||
    Object.keys(d).some((k) => !['version', 'format', 'recipes'].includes(k))
  )
    throw Error('Formato do conjunto')
  if (
    !d.recipes ||
    Object.getPrototypeOf(d.recipes) !== Object.prototype ||
    !Object.keys(d.recipes).length ||
    Object.keys(d.recipes).length > 16
  )
    throw Error('Receitas')
  const plans = Object.create(null)
  for (const [k, r] of Object.entries(d.recipes)) {
    if (!/^[a-z][a-zA-Z0-9-]{0,40}$/.test(k) || k in Object.prototype) throw Error('Identificador')
    if (r?.version !== 2) throw Error('O conjunto requer receitas v2')
    plans[k] = compileVfx(r)
    if (k === 'charge' && plans[k].components.some((c) => c.surface !== undefined))
      throw Error('A superfície requer a cena de mundo')
  }
  return plans
}
// The Studio can supply a scene and its own replay function. No director
// ports, commands, game objects, physics, clock or DOM required here.
export function previewPool(scene, { quality = 1, light, height } = {}) {
  const budget = previewDescriptor.quality[quality]
  if (!budget) throw RangeError('VFX quality')
  const fx = createVfx(scene, { ...budget, light, height })
  return {
    fx,
    budget,
    dispatch(event) {
      switch (event.type) {
        case 'pause':
          return fx.freeze(event.paused ?? true)
        case 'play':
          return fx.play(event.plan, event.binding)
        case 'cancel':
          return fx.stop(event.id)
        case 'reset':
          return fx.reset()
        case 'seek':
          if (
            !Number.isInteger(event.tick) ||
            event.tick < 0 ||
            event.tick > 3600 ||
            typeof event.replay !== 'function'
          )
            throw RangeError('VFX seek')
          fx.reset()
          for (let i = 1; i <= event.tick; i++) event.replay(i, fx)
          break
        case 'dispose':
          return fx.dispose()
        default:
          throw RangeError('VFX preview event')
      }
    },
  }
}
