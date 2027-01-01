import assert from 'node:assert/strict'
import test from 'node:test'
import { ActorPool } from '../engine/src/actor-pool.js'
import * as T from 'three'

function fixture() {
  const scene = new T.Group(), errors = {bind: false, detach: false}
  const fault = Error('host callback failure'), calls = []
  const pool = new ActorPool({
    identity: a => a.id, archetype: a => a.kind,
    bind(slot,actor,{wasFree}) {
      calls.push(['bind',actor.id,wasFree])
      assert.equal(slot.actor,actor); assert.equal(pool.get(actor),slot)
      slot.root.userData.actor = actor.id
      if (errors.bind) throw fault
      slot.root.userData.ready = actor.pose
      scene.add(slot.root)
    },
    detach(slot) {
      calls.push(['detach'])
      assert.equal(slot.actor,null)
      slot.root.removeFromParent()
      if (errors.detach) throw fault
      delete slot.root.userData.actor
      delete slot.root.userData.ready
    },
  })
  const a={id:1,kind:'human',pose:'walk'}, b={id:2,kind:'human',pose:'run'}
  const slot=pool.reserve(a,()=>({root:new T.Group()}))
  return {scene,errors,fault,calls,pool,a,b,slot}
}
test('failed first binding returns reserved rig to availability and retry runs actual callback',()=>{
  const {pool,a,slot,scene,errors,fault,calls}=fixture()
  const before=pool.stats(); errors.bind=true
  assert.throws(()=>pool.acquire(a),e=>e===fault)
  assert.deepEqual(pool.stats(),before); assert.equal(pool.get(a),undefined)
  assert.equal(slot.actor,null); assert.equal(pool.available('human'),1)
  errors.bind=false
  assert.equal(pool.acquire(a),slot); assert.equal(scene.children[0],slot.root)
  assert.equal(slot.root.userData.ready,a.pose)
  assert.deepEqual(calls,[['bind',1,true],['bind',1,true]])
  assert.equal(pool.stats().acquisitions,1); assert.equal(pool.stats().reuses,0)
})
test('active rebind failure keeps original lease and forces former actor to repair its presentation',()=>{
  const {pool,a,b,slot,errors,fault}=fixture()
  pool.acquire(a); const before=pool.stats(); errors.bind=true
  assert.throws(()=>pool.rebind(slot,b),e=>e===fault)
  assert.equal(pool.get(a),slot); assert.equal(pool.get(b),undefined)
  assert.equal(slot.actor,a); assert.deepEqual(pool.stats(),before)
  // The callback changed the object before failing. Retry old actor is not a no-op.
  assert.equal(slot.root.userData.actor,b.id)
  errors.bind=false; assert.equal(pool.acquire(a),slot)
  assert.equal(slot.root.userData.actor,a.id); assert.equal(slot.root.userData.ready,a.pose)
  assert.equal(pool.rebind(slot,b),slot)
  assert.equal(pool.get(a),undefined); assert.equal(pool.get(b),slot)
  assert.deepEqual(pool.stats(),before)
})
test('same-ID replacement binding retries, never publishes false acquisition or reuse',()=>{
  const {pool,a,slot,errors,fault,calls}=fixture()
  pool.acquire(a); const replacement={...a,pose:'jump'}, before=pool.stats()
  errors.bind=true; assert.throws(()=>pool.acquire(replacement),e=>e===fault)
  assert.equal(slot.actor,a); assert.equal(pool.get(replacement),slot)
  errors.bind=false; assert.equal(pool.acquire(replacement),slot)
  assert.equal(slot.root.userData.ready,'jump')
  assert.deepEqual(pool.stats(),before)
  const count=calls.length; pool.acquire(replacement); assert.equal(calls.length,count)
})
test('failed detach remains discoverable; retry release and reserve/reuse counts agree',()=>{
  const {pool,a,b,slot,scene,errors,fault}=fixture()
  pool.acquire(a);const before=pool.stats(); errors.detach=true
  assert.throws(()=>pool.release(slot),e=>e===fault)
  assert.equal(pool.get(a),slot);assert.equal(slot.actor,a)
  assert.deepEqual(pool.stats(),before);assert.equal(pool.available('human'),0)
  assert.equal(scene.children.length,0)
  errors.detach=false; assert.equal(pool.release(slot),true)
  assert.equal(pool.release(slot),false);assert.equal(pool.available('human'),1)
  assert.equal(pool.acquire(b),slot);assert.equal(scene.children[0],slot.root)
  assert.equal(pool.stats().acquisitions,2);assert.equal(pool.stats().reuses,1)
  assert.equal(pool.stats().releases,1)
})
test('retire can retry failed active detach without losing slot or leaking capacity',()=>{
  const {pool,a,slot,errors,fault}=fixture()
  pool.acquire(a); errors.detach=true
  assert.throws(()=>pool.retire(slot),e=>e===fault)
  assert.equal(pool.capacity('human'),1);assert.equal(pool.get(a),slot)
  errors.detach=false; assert.equal(pool.retire(slot),true)
  assert.equal(pool.retire(slot),false);assert.equal(pool.stats().capacity,0)
  assert.equal(pool.stats().retires,1);assert.equal(pool.stats().releases,1)
})
