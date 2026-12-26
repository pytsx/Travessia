import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { createCameraImpact, followCamera } from '@travessia/engine/graphics'

const near = (a,b,epsilon=1e-9) => assert.ok(Math.abs(a-b)<epsilon, `${a} vs ${b}`)
const back = {x:0,y:0,z:1}, left = {x:-1,y:0,z:0}
const norm = p=>Math.hypot(p.x,p.y,p.z)
test('one directional hit attacks quickly and returns without ringing at arbitrary frame rates',()=>{
  const a=createCameraImpact(),b=createCameraImpact()
  assert.equal(a.impulse(back),true); b.impulse(back)
  assert.equal(norm(a.sample()),0)
  const peak=a.update(.06)
  assert.ok(peak.z>.7); assert.equal(peak.x,0)
  for(let i=0;i<6;i++)b.update(.01)
  near(peak.z,b.sample().z)
  const late=a.update(.18)
  assert.ok(late.z>0 && late.z<peak.z)
  let prev=late.z
  for(let i=0;i<100;i++){const current=a.update(.02).z; assert.ok(current>=0&&current<=prev);prev=current}
  assert.equal(norm(a.sample()),0)
})
test('overlapping orthogonal and opposite hits add velocity in ongoing state without pose discontinuities',()=>{
  const a=createCameraImpact(), b=createCameraImpact()
  a.impulse(back);b.impulse(back);a.update(.09);b.update(.09)
  const before=a.sample()
  a.impulse(left,.8)
  assert.deepEqual(a.sample(),before)
  const result=a.update(.045); b.update(.045)
  assert.ok(result.x<-.4&&result.z>0)
  const before3=a.sample()
  a.impulse({x:0,z:-1},.9)
  assert.deepEqual(a.sample(),before3)
  assert.ok(a.update(.05).z<b.update(.05).z)
  const c=createCameraImpact();c.impulse(back);c.impulse({x:0,z:-1})
  assert.equal(norm(c.update(.1)),0)
  for(let i=0;i<500;i++){
    const previous=a.sample();a.impulse(back);assert.deepEqual(a.sample(),previous)
    assert.ok(norm(a.update(.004))<=1+1e-12)
  }
  assert.equal(norm(a.update(4)),0)
  assert.equal(a.impulse({x:NaN,z:1}),false)
  assert.equal(a.impulse({x:0,z:0}),false)
})
test('follow camera keeps body/aim immutable, follows world vector in both views and sweeps impact away from rock',()=>{
  const camera=new T.PerspectiveCamera(73,1,.045,365)
  const follow=followCamera(camera,{distance:3.36,response:6,fov:73,zoom:16})
  const body=Object.freeze({x:0,z:0,y:0,yaw:0,pitch:0,moving:0})
  const impact=createCameraImpact();impact.impulse(back);const sample=impact.update(.06)
  const options={body,eye:1.67,third:false,impact:sample}
  follow.update(1,options)
  assert.ok(camera.position.z>.1 && camera.rotation.x>0)
  assert.equal(body.pitch,0);assert.equal(body.yaw,0)
  follow.update(1,{...options,yaw:Math.PI})
  assert.ok(camera.position.z>.1);assert.ok(camera.rotation.x<0)
  follow.update(1,{...options,yaw:0,third:true})
  assert.ok(camera.position.z>3.4)
  follow.update(1,{...options,third:false,obstacles:[{x:0,z:.32,halfX:1,halfZ:.03,bottom:0,top:3}]})
  assert.ok(camera.position.z<=.060001)
  follow.update(1,{...options,motion:false})
  near(camera.position.z,0);near(camera.rotation.x,0)
  follow.update(1,{...options,zoom:1})
  near(camera.fov,57)
})
