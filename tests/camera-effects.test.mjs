import test from 'node:test'
import assert from 'node:assert/strict'
import { impactAim,createComposedCameraImpact,createContactCameraImpact } from '@travessia/engine/camera-effects'
import { createCameraImpact } from '@travessia/engine/graphics'
test('accepted and cosmetic layers retain independent clocks and motion-off aiming condition',()=>{
  const profile={maxTranslation:.34,maxRotation:.145},accepted=createCameraImpact(profile)
  const combined=createComposedCameraImpact({maxTranslation:.23,maxRotation:.06},profile)
  const base={yaw:0,pitch:0}
  accepted.impulse({x:1,z:0});combined.impulse({x:0,z:1},.8)
  const hit=accepted.update(.06),aim=impactAim(hit,base.yaw,base.pitch,.20)
  assert(aim.yaw>0);assert.equal(aim.pitch,0)
  const sample=combined.update(.06,hit,aim)
  assert.equal(sample.aimLock,true);assert.equal(sample.roll,aim.roll)
  assert(Math.hypot(sample.x,sample.y,sample.z)<=1)
  assert.deepEqual(accepted.sample(),hit)
  const off=combined.update(0,hit,aim,false)
  assert.deepEqual([off.x,off.y,off.z,off.roll,off.aimLock],[0,0,0,0,true])
  assert.deepEqual(base,{yaw:0,pitch:0})
})
test('one contact onset, contiguous dedup, separation/recontact, reduced motion and reset',()=>{
  const c=createContactCameraImpact()
  c.begin();assert(c.contact(1,0,-8));assert(!c.contact(1,0,-8));c.end(.06)
  c.begin();assert(!c.contact(1,0,-8));assert(!c.contact(2,.1,0));c.end(.06)
  c.begin();c.end(.06)
  c.begin();assert(c.contact(1,0,-8));assert.equal(c.end(.06,false).z,0)
  c.reset();assert.equal(c.sample().z,0)
})
