import { previewPool, compileSet } from './preview.js'
import { fixedStep } from '@travessia/engine'
import { PointLight } from '@travessia/engine/three'
export function candidate({ root, overlay, hero, vm, g, camera }, adapter) {
  const light = new PointLight(0xffffff, 0, 5),
    local = new PointLight(0xffffff, 0, 0.72)
  root.add(light)
  overlay.add(local)
  const height = (x, z) => g.field.height(x, z)
  let world, hands, plans, quality, driver
  const reset = () => {
    world.fx.reset()
    hands.fx.reset()
    driver?.reset()
  }
  function configure(data, tier) {
    const next = compileSet(data)
    if (tier !== quality) {
      hands?.fx.dispose()
      world?.fx.dispose()
      world = previewPool(root, { quality: tier, light, height })
      hands = previewPool(overlay, { quality: tier, light: local })
      quality = tier
    }
    plans = next
    driver = adapter?.({ world: world.fx, hands: hands.fx, plans, hero, vm, camera, height })
    reset()
  }
  return {
    configure,
    reset,
    step(f, kind, tick) {
      if (kind === 'dust') {
        if (tick === 1 && plans.dust) world.fx.play(plans.dust, { position: g.dust })
      } else driver?.sample(f, tick)
      hands.fx.update(fixedStep)
      world.fx.update(fixedStep, camera.position)
    },
    stats() {
      const rows = [world.fx.stats, hands.fx.stats]
      const sum = (k) => rows[0][k] + rows[1][k]
      const dropped = Object.keys(rows[0])
        .filter((k) => k.startsWith('dropped'))
        .reduce((n, k) => n + sum(k), 0)
      return {
        segments: sum('segments'),
        particles: sum('particles'),
        lost: sum('lostAnchors'),
        dropped,
        effects: sum('effects'),
        batches: sum('drawCalls'),
        instances: sum('instances'),
        budget: world.budget,
        clamped: sum('clamped'),
      }
    },
  }
}
