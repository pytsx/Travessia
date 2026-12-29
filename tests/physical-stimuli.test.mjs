import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, fixedStep } from '../engine/src/core.js'
import { projectileRuntime } from '@travessia/engine/projectiles'
import { contactStimulus, physicalStimulus, physicalStimulusSystem, orderedStimuli } from '@travessia/engine/physical-stimuli'

const hit = { version:1, sourceId:'body-1', eventId:'impact:1', tick:1, positionM:[0,1,0],
  direction:[0,-1,0], shape:'sphere', radiusM:.5, durationTicks:0, mode:'impact', massKg:4, speedMps:10 }
test('SI packets have one energy source, strict units, bounded finite geometry and duration', () => {
  const { speedMps, massKg, ...base } = hit
  const s = physicalStimulus(hit)
  assert.equal(s.energyJ, 200)
  assert.equal(s.impulseNs, 40)
  assert.deepEqual(physicalStimulus({ ...base, massKg, impulseNs:40 }), s)
  assert.equal(physicalStimulus({ ...base, mode:'thermal', heatJ:30 }).energyJ, 30)
  for (const patch of [{version:2},{massKg:0},{speedMps:-1},{direction:[0,0,0]},{positionM:[0,,1]},
    {positionM:[1,NaN,2]},{radiusM:33},{tick:1.5},{massKg:1e6,speedMps:1000},{speedMps:Infinity},
    {durationTicks:36001},{durationTicks:-1},{energyJ:1},{impulseNs:1},{heatJ:1},{speedKmh:45},
    {shape:'unknown'},{eventId:''},{positionM:[0,1,1e7]},{intensity:3}])
    assert.throws(() => physicalStimulus({ ...hit,...patch }))
  assert.throws(() => physicalStimulus({ ...base,energyJ:-1 }))
  assert.throws(() => physicalStimulus({ ...base,energyJ:1e9+1 }))
  assert.throws(() => physicalStimulus({ ...base,mode:'thermal',heatJ:1,energyJ:1 }))
  assert.ok(Object.isFrozen(s.positionM))
})
test('projectile terminal contact survives repeated notification, tick and checkpoint exactly once', () => {
  const r = projectileRuntime({ bolt:{ speed:[10,10],lifetime:3,clock:'remaining',gravity:0,group:'bolt',
    sweeps:[{id:'wall',radius:.2}],volumes:{} } })
  const body = { x:0,y:1,z:0,vx:0,vy:0,vz:10,life:3 }
  r.launch('bolt',body)
  const frame = r.begin(body,'bolt',.4,r.beginPass())
  const q = r.sweep(frame,{ wall:{ targets:[{x:0,z:2,r:.3}] } })
  r.commitPosition(frame,q.point)
  r.advanceClock(frame)
  const contact = r.finish(frame,'consume',{reason:'wall',contact:true})
  let calls = 0
  function run(checkpoint) {
    const system = physicalStimulusSystem({ checkpoint,
      collect(tick) {
        const s = contactStimulus(contact, { ...hit,tick })
        assert.equal(s.eventId,'1:0')
        assert.deepEqual(s.positionM,[0,1,1.5])
        return [s,s]
      },
      receive() { calls++; return { status:'committed' } } })
    const world = createWorld([system])
    world.step(fixedStep * 2)
    assert.equal(system.results[0].reason,'duplicate')
    return system.checkpoint()
  }
  assert.equal(run(run()).tick,4)
  assert.equal(calls,1)
})
test('fixed batch aggregates in stable order, conflicts and overflow fail before mutation', () => {
  const seed = 234890
  const list = [hit, { ...hit,sourceId:'a' },{ ...hit,eventId:'impact:2' },hit]
  function replay(rows) {
    let state = seed
    const system = physicalStimulusSystem({collect:()=>rows,receive(s) {
      state = (state * 31 + s.sourceId.length + s.energyJ) >>> 0
      return {status:'committed'}
    }})
    createWorld([system]).step(fixedStep)
    return [state, system.results, system.checkpoint()]
  }
  assert.deepEqual(replay(list),replay(list.toReversed()))
  assert.equal(replay(list)[1].length,3)
  assert.throws(()=>orderedStimuli([hit,{...hit,massKg:6}],1),/Conflicting/)
  assert.throws(()=>orderedStimuli(Array(65).fill(hit),1))
  assert.throws(()=>orderedStimuli([hit],2))
  const system = physicalStimulusSystem({collect:()=>list})
  const world = createWorld([system])
  world.pause()
  world.step(fixedStep)
  assert.equal(system.checkpoint().tick,0)
  world.pause(false)
  world.step(fixedStep)
  assert.ok(system.results.every(r=>r.reason==='unsupported'))
  assert.deepEqual(system.checkpoint().seen,[])
})
