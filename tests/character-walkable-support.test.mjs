import { test } from 'node:test'
import assert from 'node:assert/strict'
import { characterWorld, prepareCharacters } from '../engine/src/character-controller.js'

await prepareCharacters()
const dt = 1 / 60, height = 1.66, r = .27, speed = 3.3
const options = { extent: 12, resolution: 48, bounds: { x: 12, z: 12 },
  height, maxStep: .32, jumpSpeed: 4.85 }
const field = { height: () => 0 }

function walk(scenario, policy) {
  const slope = { up30: Math.tan(Math.PI / 6), up44: Math.tan(44 * Math.PI / 180),
    down30: -Math.tan(Math.PI / 6) }[scenario] ?? 0
  const world = characterWorld({ height: (x,z) => z * slope },
    { ...options, ...(policy === undefined ? {} : { walkableGrounded: policy }) })
  const actor = { x: 0, z: 0, y: 0, vy: 0, grounded: true, r }
  const solids = scenario === 'small-step' ? [{ id: 'step', x: 0, z: 1.5, halfX: 1, halfZ: .5, bottom: 0, top: .25 }]
    : scenario === 'high-wall' ? [{ id: 'wall', x: 0, z: 1.5, halfX: 1, halfZ: .2, bottom: 0, top: 1 }]
    : scenario === 'bridge' ? [{ id: 'deck', x: 0, z: 2, halfX: 1, halfZ: 1, bottom: -.1, top: .2 }] : []
  try {
    world.sync(solids)
    const frames = []
    for (let i = 0; i < 120; i++) {
      let normal, receipt
      world.step(actor, dt, { dx: 0, dz: speed * dt, jump: scenario === 'jump' && i === 20,
        onSupport: (n, witness) => { normal = n; receipt = witness } })
      if (policy === true) {
        assert.equal(!!receipt, actor.grounded)
        assert.equal(!!normal, actor.grounded)
        if (receipt) {
          assert.ok(['lower-cap', 'resolved-contact'].includes(receipt.source))
          assert.ok(receipt.normal.y >= Math.SQRT1_2 - 1e-4)
          assert.ok([receipt.point.x, receipt.point.y, receipt.point.z].every(Number.isFinite))
        }
      }
      frames.push({ actor: { ...actor }, normal, receipt })
    }
    return frames
  } finally { world.dispose() }
}

for (const scenario of ['flat','up30','up44','down30','small-step','high-wall','bridge','jump']) {
  test('walkable support: ' + scenario + ' preserves native movement and legacy default', () => {
    const baseline = walk(scenario, false), omitted = walk(scenario, undefined), strict = walk(scenario, true)
    assert.deepEqual(omitted, baseline)
    const maxZ = Math.max(...strict.map((f,i) => Math.abs(f.actor.z - baseline[i].actor.z)))
    const maxY = Math.max(...strict.map((f,i) => Math.abs(f.actor.y - baseline[i].actor.y)))
    if (['flat','up30','up44','down30','high-wall'].includes(scenario)) {
      assert.equal(maxZ, 0)
      assert.equal(maxY, 0)
    } else {
      // The extra airborne step on an unsupported lip is purposeful.
      assert.ok(maxZ < .00005 && maxY < .0015)
    }
    if (['small-step','bridge'].includes(scenario)) {
      assert.ok(baseline.some(f => f.actor.grounded && !f.normal), 'reproduce the false native support receipt')
      assert.ok(strict.some(f => !f.actor.grounded))
      assert.ok(strict.at(-1).actor.z > 6)
    }
    if (scenario === 'high-wall') assert.ok(strict.at(-1).actor.z < 1.2, 'wall still blocks motion')
    if (scenario === 'jump') {
      assert.equal(Math.max(...baseline.map(f=>f.actor.y)), Math.max(...strict.map(f=>f.actor.y)))
      assert.ok(strict.some(f=>!f.actor.grounded && f.actor.vy>0))
      assert.ok(strict.at(-1).actor.grounded)
    }
  })
}

test('streamed void: no support, no adoption and no second jump; gravity is unmodified', () => {
  const world = characterWorld(field,{...options, streamedTerrain:true, walkableGrounded:true})
  const actor = {x:0,z:0,y:2,vy:0,grounded:false,r}
  try {
    for (let i = 0; i < 30; i++) {
      world.step(actor,dt,{dx:0,dz:0,jump:i===6,onSupport:(n,witness)=>{
        assert.equal(n,null);assert.equal(witness,null)
      }})
      assert.equal(actor.grounded,false)
      assert.ok(Math.abs(actor.vy+9.81*(i+1)*dt)<1e-10)
      assert.ok(Math.abs(actor.y-(2-.5*9.81*((i+1)*dt)**2))<1e-6)
    }
    assert.equal(world.probeAdoption(actor,dt,{dx:0,dz:0}),null)
  } finally { world.dispose() }
})

test('streamed vertical wall cannot support or launch an airborne capsule', () => {
  const world = characterWorld(field,{...options, streamedTerrain:true, walkableGrounded:true})
  const actor = {x:0,z:0,y:2,vy:0,grounded:false,r}
  try {
    world.sync([{id:'wall',x:0,z:.9,halfX:2,halfZ:.15,bottom:-2,top:6}])
    let hit=false
    for(let i=0;i<30;i++){
      world.step(actor,dt,{dx:0,dz:speed*dt,jump:i===20,onContact:id=>{if(id==='wall')hit=true},
        onSupport:(n,witness)=>{assert.equal(n,null);assert.equal(witness,null)}})
      assert.equal(actor.grounded,false)
      assert.ok(actor.vy<0)
    }
    assert.ok(hit)
    assert.ok(actor.z<.6)
    assert.ok(Math.abs(actor.vy+4.905)<1e-10)
    // Native wall sweep can shave a few millimetres from descent. Velocity remains true free fall.
    assert.ok(Math.abs(actor.y-.77375)<.01)
  } finally {world.dispose()}
})

for (const splitSupport of [false,true]) {
  test('finite streamed terrain witness, adoption and live removal, splitSupport='+splitSupport,()=>{
    const world=characterWorld(field,{...options,streamedTerrain:true,walkableGrounded:true,splitSupport})
    const actor={x:3,z:4,y:1,vy:0,grounded:false,r}
    try {
      world.addTerrain(1,new Float32Array([1,.2,2,1,.2,6,5,.2,2,5,.2,6]),new Uint32Array([0,1,2,2,1,3]))
      let receipt
      for(let i=0;i<100;i++)world.step(actor,dt,{dx:0,dz:0,onSupport:(n,witness)=>{
        if(n){assert.ok(witness);assert.ok(n.y>=Math.SQRT1_2-1e-4);receipt=witness}
      }})
      assert.equal(actor.grounded,true)
      assert.ok(Object.isFrozen(receipt)&&Object.isFrozen(receipt.normal)&&Object.isFrozen(receipt.point))
      assert.ok(Math.abs(receipt.point.y-.2)<.0001&&Math.abs(receipt.point.x-3)<.003&&Math.abs(receipt.point.z-4)<.003)
      assert.ok(Math.abs((splitSupport?actor.support:actor.y)-.2)<.001)
      assert.ok(world.probeAdoption(actor,dt,{dx:0,dz:.01}))
      world.removeTerrain(1)
      world.step(actor,dt,{dx:0,dz:0,onSupport:(n,witness)=>{assert.equal(n,null);assert.equal(witness,null)}})
      assert.equal(actor.grounded,false)
      assert.ok(actor.vy<0)
      assert.equal(world.probeAdoption(actor,dt,{dx:0,dz:0}),null)
    } finally {world.dispose()}
  })
}

test('walkable support option rejects nonboolean values', () => {
  assert.throws(()=>characterWorld(field,{...options,walkableGrounded:'true'}),/Invalid walkable support policy/)
})
