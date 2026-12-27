import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {createCameraTension,createCameraImpact} from '@travessia/engine'
import {followCamera} from '@travessia/engine/graphics'
const norm=x=>Math.hypot(x.x,x.y,x.z)
test('continuous tension follows increasing external progress, deterministic bounded wave, cancel/release/accessibility',()=>{
 const a=createCameraTension(),b=createCameraTension()
 assert.deepEqual(a.update(1/60,0),a.sample())
 let strength=0,low=0,high=0
 for(let i=1;i<=60;i++){
   const progress=i/60,x=a.update(1/60,progress)
   assert.deepEqual(x,b.update(1/60,progress))
   assert.ok(x.strength>=strength&&norm(x)<=x.maxTranslation+1e-12&&Math.abs(x.roll)<=.012)
   strength=x.strength
   if(i<=15)low=Math.max(low,norm(x))
   if(i>=45)high=Math.max(high,norm(x))
 }
 assert.ok(high>low*3&&strength>.8)
 const canceled=a.update(1/60,0)
 assert.ok(canceled.strength>0&&canceled.strength<strength)
 for(let i=0;i<24;i++)a.update(1/60,0)
 assert.equal(norm(a.sample()),0);assert.equal(a.sample().roll,0)
 assert.equal(norm(b.update(0,1,{released:true})),0)
 b.update(.06,1);assert.ok(b.sample().strength>0)
 assert.equal(norm(b.update(0,1,{enabled:false})),0)
 assert.equal(b.sample().roll,0)
 assert.throws(()=>createCameraTension({maxTranslation:.3}))
 assert.throws(()=>createCameraTension({maxHz:30}))
})
test('tension uses one bounded swept displacement, preserves effective targeting, and cannot move the body',()=>{
 const camera=new T.PerspectiveCamera(73,1,.045,365),follow=followCamera(camera,{distance:3.36,response:6,fov:73,zoom:16})
 const body=Object.freeze({x:0,z:0,y:0,yaw:0,pitch:0,moving:0}),anchor=new T.Vector3(0,1.67,-10)
 const tension={x:.027,y:.015,z:0,roll:.013,maxTranslation:.037}
 const options={body,eye:1.67,third:false,aimDistance:10,tension}
 for(const third of [false,true]){
   follow.reset();follow.update(1,{...options,third,tension:undefined});const prior=camera.position.clone()
   follow.reset();follow.update(1,{...options,third})
   assert.ok(camera.position.distanceTo(prior)>0.01&&camera.position.distanceTo(prior)<=.037+1e-8)
   assert.ok(camera.getWorldDirection(new T.Vector3()).dot(anchor.clone().sub(camera.position).normalize())>1-1e-9)
   assert.equal(body.yaw,0);assert.equal(body.pitch,0)
 }
 const impact=createCameraImpact({maxTranslation:.23});impact.impulse({x:1,z:0})
 const hit=impact.update(.06)
 follow.reset();follow.update(1,{...options,impact:hit})
 assert.ok(camera.position.distanceTo(new T.Vector3(0,1.67,0))<=.23+1e-9)
 follow.reset();follow.update(1,{...options,obstacles:[{x:.25,z:0,halfX:.01,halfZ:1,bottom:0,top:3}]})
 assert.ok(camera.position.x<.027)
 follow.reset();follow.update(1,{...options,motion:false})
 assert.deepEqual(camera.position.toArray(),[0,1.67,0]);assert.equal(camera.rotation.z,0)
})

test('game-defined action profiles select exact cycle counts, patterns, reset on switch/unknown, optional pulse remains separate',async()=>{
 const {createCameraChargeTension}=await import('@travessia/engine')
 const controller=createCameraChargeTension({
  spell:{cycles:4,pattern:'lateral',maxTranslation:.035},
  mechanism:{cycles:2,pattern:'vertical',maxTranslation:.02},
 })
 let sign=0,crossings=0
 for(let i=1;i<=240;i++){
  const s=controller.update(1/240,{action:'spell',progress:i/240})
  if(Math.abs(s.x)>1e-7){const next=Math.sign(s.x);if(sign&&next!==sign)crossings++;sign=next}
  assert.ok(Math.abs(s.y)<=.035*.14+1e-12)
 }
 assert.equal(crossings,7,'four entire oscillations over the normalized action')
 assert.equal(controller.update(0,{action:'mechanism',progress:0}).strength,0)
 const vertical=controller.update(.1,{action:'mechanism',progress:.3});assert.ok(Math.abs(vertical.x)<=.02*.14+1e-12)
 assert.equal(controller.update(0,{action:'unknown',progress:1}).strength,0)
 assert.equal(controller.update(0,{action:'spell',progress:1,enabled:false}).strength,0)
 assert.throws(()=>createCameraChargeTension({spell:{cycles:100}}))
 // An independent one-shot uses the existing impulse solver, not a fake
 // charged action. One accepted pulse has its original immediate response.
 const impulse=createCameraImpact();impulse.impulse({x:0,y:0,z:1},.5)
 assert.ok(norm(impulse.update(.06))>0)
 assert.equal(controller.sample().strength,0)
})
