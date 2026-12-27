import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from '@travessia/engine/three'
import {spawnCharacter,fixedStep} from '@travessia/engine'
import {characterController,prepareCharacters} from '@travessia/engine/character-controller'
import {followCamera} from '@travessia/engine/graphics'
import {blank,makeWorld,studioSpec,movementProfile} from '../studio/world.js'
import {studioMotion} from '../studio/player-motion.js'
import {createStudioCameraProfile,defaultPlayProfile,studioCameraElevation} from '../studio/play-profile.js'

await prepareCharacters()
test('authored steep Studio terrain: actual native support drives 1P slope and reticle, identical physics and firing ray',()=>{
  const doc={...blank(),relief:'hills',amplitude:8,seed:42},before=JSON.stringify(doc)
  const field=makeWorld(doc).field
  const a=characterController(studioSpec,field,{splitSupport:false}),b=characterController(studioSpec,field,{splitSupport:false})
  const ca=new PerspectiveCamera(60,16/9),cb=ca.clone()
  const baseline=followCamera(ca,studioSpec.camera),candidate=createStudioCameraProfile(cb,undefined,{walkSpeed:movementProfile('action').walk})
  const p=spawnCharacter(studioSpec,{x:-20,z:-15,yaw:0}),q={...p}
  p.pitch=q.pitch=-.04
  const ma=studioMotion(movementProfile('action')),mb=studioMotion(movementProfile('action'))
  let support,peak=0,standing=0,don=0
  try{
    a.sync([]);b.sync([])
    for(let tick=0;tick<120;tick++){
      const input=tick<60?{}:{z:1}
      ma.step(p,fixedStep,input,field,a)
      mb.step(q,fixedStep,input,field,b,undefined,undefined,n=>{support=n})
      assert.deepEqual(q,p)
      assert.ok(support&&q.grounded)
      const state={body:q,eye:field.height(q.x,q.z)+q.y+1.65,third:false,obstacles:[],height:field.height}
      baseline.update(fixedStep,{...state,body:p,elevation:studioCameraElevation})
      candidate.update(fixedStep,{...state,support})
      assert.deepEqual(cb.position.toArray(),ca.position.toArray())
      const angle=ca.quaternion.angleTo(cb.quaternion)
      peak=Math.max(peak,angle);if(tick<60)standing=Math.max(standing,angle)
      if(candidate.aimDirection){
        const prior=ca.getWorldDirection(new Vector3())
        assert.ok(prior.distanceTo(candidate.aimDirection)<1e-12,'authoritative aim unchanged')
        const projected=prior.multiplyScalar(10).add(new Vector3(q.x,state.eye,q.z)).project(cb)
        assert.ok(candidate.presentationAim)
        assert.ok(Math.hypot(projected.x-candidate.presentationAim.x,projected.y-candidate.presentationAim.y)<1e-10)
        don++
      }
    }
    assert.ok(standing>.04,JSON.stringify({standing,support}))
    assert.ok(peak>.08&&don>100,JSON.stringify({peak,don}))
    // 3P and OS motion reduction reset the presentation layer, preserving
    // the existing generic boom and authoritative aim behavior.
    for(const [third,hardware] of [[true,{}],[false,{reducedMotion:true}]]){
      const state={body:q,eye:field.height(q.x,q.z)+q.y+1.65,third,obstacles:[],height:field.height}
      baseline.update(fixedStep,{...state,body:p,elevation:studioCameraElevation,motion:!hardware.reducedMotion})
      candidate.update(fixedStep,{...state,support},hardware)
      assert.deepEqual(cb.position.toArray(),ca.position.toArray())
      assert.deepEqual(cb.quaternion.toArray(),ca.quaternion.toArray())
      assert.equal(candidate.aimDirection,null);assert.equal(candidate.presentationAim,null)
      assert.deepEqual(candidate.slope,{pitch:0,roll:0})
    }
    // Dash and jump both traverse the same support observer path.
    ma.request([0,1]);mb.request([0,1]);
    ma.step(p,fixedStep,{},field,a);mb.step(q,fixedStep,{},field,b,undefined,undefined,n=>{support=n})
    assert.deepEqual(q,p);assert.ok(support)
    ma.clear(p);mb.clear(q)
    ma.step(p,fixedStep,{jump:true},field,a);mb.step(q,fixedStep,{jump:true},field,b,undefined,undefined,n=>{support=n})
    assert.deepEqual(q,p);assert.equal(q.grounded,false);assert.equal(support,null)
    candidate.reset();assert.deepEqual(candidate.slope,{pitch:0,roll:0})
    assert.equal(JSON.stringify(doc),before)
    console.log({nativeStandingTilt:standing,nativeMovingTilt:peak,raySamples:don})
  }finally{a.dispose();b.dispose()}
})

test('flat native seam noise stays bounded and settles; authored no-motion remains exact',()=>{
  const field=makeWorld(blank()).field
  const physics=characterController(studioSpec,field,{splitSupport:false}),body=spawnCharacter(studioSpec,{x:0,z:7})
  const motion=studioMotion(movementProfile('action')),a=new PerspectiveCamera(60),b=a.clone()
  const baseline=followCamera(a,studioSpec.camera),candidate=createStudioCameraProfile(b)
  let support,peak=0
  try{
    physics.sync([])
    for(let i=0;i<180;i++){
      motion.step(body,fixedStep,{z:i<50?1:0},field,physics,undefined,undefined,n=>{support=n})
      const state={body,eye:field.height(body.x,body.z)+body.y+1.65,third:false,obstacles:[],height:field.height}
      baseline.update(fixedStep,{...state,elevation:studioCameraElevation});candidate.update(fixedStep,{...state,support})
      assert.deepEqual(a.position.toArray(),b.position.toArray())
      const angle=a.quaternion.angleTo(b.quaternion)
      peak=Math.max(peak,angle)
      if(candidate.aimDirection)assert.ok(a.getWorldDirection(new Vector3()).distanceTo(candidate.aimDirection)<1e-12)
    }
    // Native shape casts at grid seams can briefly report a small lateral
    // normal even on the exact flat authored field. Existing smoothing
    // bounds that presentation noise; don't fake geometry or modify KCC.
    assert.ok(peak<.02,JSON.stringify({peak}))
    assert.deepEqual(a.quaternion.toArray(),b.quaternion.toArray())
    assert.equal(candidate.presentationAim,null)
    const off=structuredClone(defaultPlayProfile);off.feedback.motion=false
    const disabled=createStudioCameraProfile(b,off)
    disabled.update(fixedStep,{body,eye:1.65,third:false,support:{x:.6,y:.8,z:0}})
    assert.deepEqual(disabled.slope,{pitch:0,roll:0})
  }finally{physics.dispose()}
})
