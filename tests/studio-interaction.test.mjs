import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, makeWorld, simulate, studioSpec } from '../studio/world.js'
import { studioInteractions } from '../studio/world-interaction.js'
import { terrainGrid } from '@travessia/engine'
import { characterController } from '@travessia/engine/character-controller'

const entity = (id, extra={}) => ({ id, kind: 'block', x: 0, y: 0, z: 5.4, scale: 1,
  yaw: 0, solid: true, dynamic: true, ...extra })
function setup(doc, terrain = makeWorld(doc)) {
  const sim = simulate(doc,terrain)
  const physics = characterController(studioSpec, terrain.field, { splitSupport: false })
  const player = { x: 0, z: 7, yaw: 0, y: .9 + terrain.field.height(0,7) }
  const interactions = studioInteractions(sim, {
    actor: () => player, clearSegment: (from,to,id) => physics.clearSegment(from,to,id)
  })
  const tick = intent => {
    physics.sync(sim.colliders())
    interactions.step(intent)
    sim.step(1/60)
  }
  return { player, sim, interactions, tick, dispose() { interactions.dispose();physics.dispose();sim.dispose() } }
}
test('real Studio Rapier impulse at marker, visible pose and KCC proxy agree; doc/export/reset preserved', () => {
  const doc = { ...blank(), entities: [entity(1), entity(2,{ z: 3.0, dynamic: false, scale: 2 })] }
  const authored = structuredClone(doc), s = setup(doc)
  try {
    s.tick(false)
    assert.equal(s.interactions.status.target,1)
    const start=s.sim.interactionPosition(1)
    s.tick(true)
    for(let i=0;i<7;i++)s.tick(false)
    assert.equal(s.interactions.status.committed,0)
    s.tick(false)
    assert.equal(s.interactions.status.committed,1)
    for(let i=0;i<120;i++)s.tick(false)
    const end=s.sim.interactionPosition(1)
    assert.ok(start.z-end.z>.25 && end.z>=4.45, JSON.stringify({start,end}))
    assert.ok(Math.abs(end.x-start.x)<.02)
    assert.equal(s.sim.colliders().find(c=>c.id===1).z,end.z)
    assert.deepEqual(doc,authored)
    const reset=simulate(doc, makeWorld(doc))
    assert.equal(reset.interactionPosition(1).z,5.4)
    reset.dispose()
  } finally { s.dispose() }
})
test('wall, range, unsupported body, and cancellation cannot invoke physical push', () => {
  for(const doc of [
    {...blank(),entities:[entity(1,{z:5}),entity(2,{z:6.1,dynamic:false})]},
    {...blank(),entities:[entity(1,{z:2.8})]},
    {...blank(),entities:[entity(1,{y:3})]},
    {...blank(),entities:[entity(1,{solid:false})]}
  ]){
    const s=setup(doc)
    try{
      s.tick(false)
      assert.equal(s.interactions.status.target,undefined)
      s.tick(true)
      for(let i=0;i<18;i++)s.tick(false)
      assert.equal(s.interactions.status.committed,0)
    } finally {s.dispose()}
  }
  const s=setup({...blank(),entities:[entity(1)]})
  try{
    s.tick(false)
    assert.equal(s.interactions.status.target,1)
    s.tick(true);s.player.z=12
    for(let i=0;i<20;i++)s.tick(false)
    assert.equal(s.interactions.status.committed,0)
    assert.equal(s.interactions.status.cancelled,1)
    assert.ok(Math.abs(s.sim.interactionPosition(1).z-5.4)<.01)
  } finally{s.dispose()}
})

test('gentle slope, same native body: contextual action travels farther than gravity-only control', () => {
  const doc={...blank(),entities:[entity(1)]}
  const terrain = () => ({ field:terrainGrid(32,128,(_,z)=>.03*z), foundations:new Map() })
  const a=setup(doc,terrain()), b=setup(doc,terrain())
  try {
    a.tick(false);b.tick(false)
    assert.equal(a.interactions.status.target,1)
    a.tick(true);b.tick(false)
    for(let i=0;i<50;i++){a.tick(false);b.tick(false)}
    const pushed=a.sim.interactionPosition(1), baseline=b.sim.interactionPosition(1)
    assert.equal(a.interactions.status.committed,1)
    assert.equal(b.interactions.status.committed,0)
    assert.ok(baseline.z-pushed.z>.25,JSON.stringify({baseline,pushed}))
    assert.ok(Math.abs(pushed.y-.03*pushed.z)<.04)
    assert.equal(a.sim.colliders().find(c=>c.id===1).z,pushed.z)
  } finally{a.dispose();b.dispose()}
})
