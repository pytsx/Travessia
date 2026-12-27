import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, Object3D, Vector3 } from 'three'
import { compileVfx, createVfx, vfxCatalog } from '@travessia/engine/vfx'

const recipe = (...components) => compileVfx({version:1, components})
const frame = (scene, mode = 'additive') => {
  const mesh = scene.children.find(o => !o.isInstancedMesh && o.material.blending === (mode==='alpha' ? 1 : 2))
  const g = mesh.geometry
  return [...g.attributes.tint.data.array.slice(0, g.instanceCount * 12)]
}
const tick = (fx,n) => {for (let i=0;i<n;i++) fx.update(1/60)}

test('VFX v1 validates authoring, bounded inputs, named offsets and immutable parameters', () => {
  const doc = {version:1, markers:[{id:'cue',at:.25}], parameters:{color:'#55ff44', size:2},
    components:[{type:'ring', start:'cue', size:'$size', color:'$color'}]}
  const r = compileVfx(doc, {size:.75})
  assert.equal(r.components[0].size,.75)
  assert.equal(r.components[0].start,.25)
  assert.equal(r.components[0].color.getHex(),0x55ff44)
  assert.throws(()=>{r.components[0].position.x=1})
  assert.equal(doc.components[0].size,'$size')
  for (const override of [{version:2},{seed:NaN},{markers:[]},{markers:[...doc.markers,...doc.markers]},
    {components:[]},{components:Array(17).fill({type:'beam'})},{parameters:{}},{gameplay:1}])
    assert.throws(()=>compileVfx({...doc,...override}))
  for (const input of [{type:'constructor'},{life:Infinity},{duration:0},{blend:'bad'},{position:[1,2]},
    {rate:1e8},{shape:'bad'},{sizeCurve:[1,NaN]},{opacity:-1},{burst:.1},{color:'#xxx'},
    {direction:[0,0,0]},{socket:'__proto__'},{damage:1},{action:'hit'},{type:'wave',segments:400}])
    assert.throws(()=>recipe({type:'dust', ...input}))
  const fx = createVfx(new Scene())
  assert.throws(()=>fx.play(doc))
  assert.throws(()=>fx.update(-1))
  assert.throws(()=>fx.update(NaN))
  assert.throws(()=>createVfx(new Scene(),{particles:0}))
})

test('all palette entries produce real geometry in isolation and drain to zero', () => {
  const scene = new Scene(), fx = createVfx(scene)
  for (const type of Object.keys(vfxCatalog)) {
    fx.play(recipe({type}))
    tick(fx,8)
    assert.equal(fx.stats.drawCalls,1,type)
    assert.ok(scene.children.some(m=>m.visible && (m.count || m.geometry.instanceCount)),type)
    tick(fx,205)
    assert.equal(fx.stats.effects,0,type)
    assert.equal(fx.stats.drawCalls,0,type)
  }
  fx.dispose()
  assert.equal(scene.children.length,0)
})

test('seed, external clock, sockets, pause, rebase of live trails and release', () => {
  const scene = new Scene(), socket = new Object3D(), parent = new Object3D()
  parent.position.set(4,5,6)
  parent.add(socket)
  const fx = createVfx(scene)
  const mix = recipe({type:'trail',socket:'wrist'}, {type:'particles',burst:1,rate:0,speed:0},
    {type:'sphere',socket:'wrist'})
  assert.throws(()=>fx.play(mix))
  const id = fx.play(mix, {sockets:{wrist:socket}, position:{x:10,y:11,z:12}})
  socket.position.x = 1
  tick(fx,1)
  const data = frame(scene)
  assert.deepEqual(data.slice(0,3),[4,5,6])
  assert.deepEqual(data.slice(4,7),[5,5,6])
  assert.deepEqual(data.slice(12,15),[10,11,12])
  fx.freeze()
  tick(fx,32)
  assert.deepEqual(frame(scene),data)
  assert.equal(fx.play(mix),0)
  const d = new Vector3(-4,1,2)
  fx.rebase(d)
  assert.equal(parent.position.x,4)
  parent.position.add(d)
  const rebased = frame(scene)
  assert.deepEqual(rebased.slice(0,3),[0,6,8])
  assert.deepEqual(rebased.slice(4,7),[1,6,8])
  assert.deepEqual(rebased.slice(12,15),[6,12,14])
  assert.equal(scene.children.find(o=>o.isInstancedMesh&&o.visible).instanceMatrix.array[12],1)
  fx.freeze(false)
  tick(fx,1)
  assert.deepEqual(frame(scene).slice(24,27),[1,6,8])
  assert.equal(fx.stop(id),true)
  assert.equal(fx.stop(id),false)
  assert.equal(fx.stats.particles,0)
  assert.equal(fx.stats.drawCalls,0)
  fx.dispose()
  fx.dispose()
  assert.equal(fx.play(mix),0)
})

test('fixed samples, seeded shapes, wind and gravity replay without consuming host randomness', () => {
  const scene = new Scene(), fx = createVfx(scene)
  const r = recipe(...['disc','sphere','ring','point'].map(shape=>({
    type:'particles', shape, radius:.4, rate:40, life:.8, wind:[.1,0,0], gravity:-2,
  })))
  function run(seed) {
    fx.reset()
    fx.play(r,{seed})
    tick(fx,25)
    return frame(scene)
  }
  const before = Math.random
  try {
    Math.random=()=>{throw Error('shared RNG')}
    assert.deepEqual(run(7),run(7))
    assert.notDeepEqual(run(7),run(8))
  } finally { Math.random=before }
  fx.reset()
  fx.play(recipe({type:'particles',speed:0,burst:1,rate:0,wind:[2,0,0],gravity:-4}))
  fx.update(.5)
  assert.deepEqual(frame(scene).slice(0,3),[.25,-.5,0])
})

test('budgets, LOD, no catch-up, pooled records and independent blend paths', () => {
  const scene = new Scene(), fx = createVfx(scene,{particles:12,segments:16,spheres:1,effects:1,near:4,far:9})
  const r = recipe({type:'sphere'},{type:'sphere',blend:'alpha'},{type:'ring',segments:32},
    {type:'sparks',burst:8,limit:5},{type:'dust',burst:11})
  fx.play(r)
  assert.equal(fx.play(r),0)
  fx.update(.1)
  const s=fx.stats
  assert.deepEqual([s.drawCalls,s.segments,s.particles,s.spheres],[3,12,12,1])
  assert.deepEqual([s.droppedEffects,s.droppedParticles,s.droppedSegments,s.droppedSpheres],[1,7,32,1])
  const buffers=scene.children.map(m=>m.instanceMatrix?.array ?? m.geometry.attributes.tint.data.array)
  const single=recipe({type:'particles',burst:10,rate:0})
  for (const [x,expected] of [[0,10],[6,5],[10,0]]) {
    fx.reset()
    fx.play(single)
    fx.update(.1,{x,y:0,z:0})
    assert.equal(s.particles,expected)
    fx.update(.1,{x:0,y:0,z:0})
    assert.equal(s.particles,expected)
  }
  fx.reset()
  const stream=recipe({type:'particles',rate:60,life:.13,duration:60})
  fx.play(stream)
  tick(fx,3600)
  assert.equal(s.rngAllocations,1)
  assert.equal(s.emitted,3600)
  assert.ok(s.peakParticles<=8)
  assert.equal(fx.allocations.particleSlots,12)
  scene.children.forEach((m,i)=>assert.equal(m.instanceMatrix?.array ?? m.geometry.attributes.tint.data.array,buffers[i]))
})
