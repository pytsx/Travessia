import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { compileVfx, createVfx } from '@travessia/engine/vfx'
import { studioSpec } from '../studio/world.js'
import energy from '../studio/vfx/energy.json' with { type: 'json' }
import dust from '../studio/vfx/dust.json' with { type: 'json' }

for (const [name, data, draws] of [['energy', energy, 2], ['dust', dust, 1]]) {
  test('Studio VFX · '+name+' · complete clip within the native budget at 10/30/60/120 Hz', () => {
    const scene = new Scene()
    const budget = studioSpec.budgets.particles
    const fx = createVfx(scene,{particles:budget,segments:192,spheres:8,effects:4})
    const r = compileVfx(JSON.parse(JSON.stringify(data)))
    const follow = new Vector3()
    for (const hz of [10,30,60,120]) {
      fx.reset()
      fx.play(r,{follow})
      fx.update(0)
      let peakDraws = 0
      for (let i = 1; i <= Math.ceil((r.duration+.2)*hz); i++) {
        follow.x = Math.sin(i/hz)
        fx.update(1/hz)
        peakDraws = Math.max(peakDraws,fx.stats.drawCalls)
      }
      const s = fx.stats
      assert.equal(peakDraws,draws)
      assert.equal(s.particles+s.effects+s.drawCalls,0)
      assert.equal(s.droppedParticles+s.droppedEffects+s.droppedSegments+s.droppedSpheres,0)
      assert.ok(s.peakParticles>40 && s.peakParticles<=budget)
      assert.equal(s.rngAllocations,r.components.filter(c=>c.emits).length)
    }
    fx.dispose()
    assert.equal(scene.children.length,0)
  })
}
