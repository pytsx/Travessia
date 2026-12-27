import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {followCamera} from '@travessia/engine/graphics'
import {createContactCameraImpact} from '@travessia/engine/camera-effects'
import {studioSpec} from '../studio/world.js'
import {defaultPlayProfile,validatePlayProfile,resolvePlayFeedback,createStudioCameraProfile,createStudioControlProfile,studioCameraElevation} from '../studio/play-profile.js'

const edit=()=>structuredClone(defaultPlayProfile)
test('legacy absent profile preserves exact real Studio camera and input; strict version and finite camera bounds',()=>{
  assert.equal(validatePlayProfile(undefined),defaultPlayProfile)
  const {startPOV,...camera}=defaultPlayProfile.camera
  assert.deepEqual(camera,studioSpec.camera)
  assert.equal(startPOV,'first');assert.equal(defaultPlayProfile.input.doubleTapMs,studioSpec.input.doubleTap.windowMs)
  assert.equal(defaultPlayProfile.input.lookSensitivity,.0024);assert.equal(studioCameraElevation,-.32)
  const profile=edit();Object.assign(profile.camera,{distance:6,fov:75,shoulder:-.4,response:10,startPOV:'third'})
  Object.assign(profile.input,{lookSensitivity:.003,doubleTapMs:350})
  const result=validatePlayProfile(JSON.parse(JSON.stringify(profile)))
  assert.deepEqual(result,profile);assert(Object.isFrozen(result)&&Object.isFrozen(result.camera)&&Object.isFrozen(result.input))
  profile.camera.distance=10;assert.equal(result.camera.distance,6)
  for(const mutate of [
    p=>p.version=2,p=>p.deviceReducedMotion=true,p=>p.camera.fov=NaN,p=>p.camera.fov=181,
    p=>p.camera.distance=0,p=>p.camera.shoulder=Infinity,p=>p.camera.response=0,p=>p.camera.startPOV='free',
    p=>p.input.doubleTapMs=1.5,p=>p.input.lookSensitivity=0,p=>p.input.bindings={KeyW:'magic'},
    p=>p.feedback.motion='false',p=>p.feedback.osReducedMotion=true,p=>delete p.camera.shoulder,
  ]){const bad=edit();mutate(bad);assert.throws(()=>validatePlayProfile(bad),/Perfil de jogador inválido/)}
  assert.throws(()=>validatePlayProfile(null),/Perfil/)
})
test('hardware reduced motion and explicit diagnostic opt-out do not change authored feedback',()=>{
  const profile=edit(),before=JSON.stringify(profile)
  assert.deepEqual(resolvePlayFeedback(profile),{motion:true,contact:true})
  assert.deepEqual(resolvePlayFeedback(profile,{reducedMotion:true}),{motion:false,contact:false})
  assert.deepEqual(resolvePlayFeedback(profile,{contactCameraRequested:false}),{motion:true,contact:false})
  assert.equal(JSON.stringify(profile),before)
  profile.feedback.contact=false
  assert.deepEqual(resolvePlayFeedback(profile),{motion:true,contact:false})
  profile.feedback.motion=false
  assert.deepEqual(resolvePlayFeedback(profile),{motion:false,contact:false})
})
const pose=cam=>({p:cam.position.toArray(),q:cam.quaternion.toArray(),fov:cam.fov})
test('default camera adapter uses exactly original followCamera in first and third person, including obstruction',()=>{
  const cam1=new T.PerspectiveCamera(60),cam2=new T.PerspectiveCamera(60)
  const baseline=followCamera(cam1,studioSpec.camera),candidate=createStudioCameraProfile(cam2)
  const body={x:0,y:0,z:0,yaw:.3,pitch:-.04,moving:0},before=structuredClone(body)
  const obstacles=[{x:-.45,z:1.2,r:.7,h:3}],height=()=>0
  assert.equal(candidate.initialThird,false)
  for(const third of [false,true,true,false]){
    const state={body,eye:1.6,third,obstacles,height}
    assert.equal(candidate.update(1/60,state),baseline.update(1/60,{...state,elevation:-.32}))
    assert.deepEqual(pose(cam2),pose(cam1))
  }
  assert.deepEqual(body,before)
  candidate.reset();baseline.reset()
  const contact=createContactCameraImpact({profile:{maxTranslation:.10,maxRotation:0}})
  contact.begin();contact.contact(1,5,0,{x:0,y:0,z:0,yaw:body.yaw,pitch:body.pitch,kind:'feet'});contact.end(1/60,true)
  const impact=contact.sample(),state={body,eye:1.6,third:false,obstacles:[],height,impact}
  candidate.update(1/60,state,{reducedMotion:true})
  baseline.update(1/60,{...state,impact:undefined,elevation:-.32,motion:false})
  assert.deepEqual(pose(cam2),pose(cam1));assert.deepEqual(body,before)
})
test('configured camera profiles alter only presentation and preserve authored starting POV',()=>{
  const definition=edit();Object.assign(definition.camera,{startPOV:'third',distance:5.5,fov:75,shoulder:-.3})
  const cam=new T.PerspectiveCamera(60),profile=createStudioCameraProfile(cam,definition),body={x:0,y:0,z:0,yaw:0,pitch:0,moving:0}
  assert.equal(profile.initialThird,true)
  profile.update(1,{body,eye:1.6,height:()=>0,obstacles:[]})
  assert.equal(cam.fov,75);assert(cam.position.x<0);assert(cam.position.z>5)
  assert.deepEqual(body,{x:0,y:0,z:0,yaw:0,pitch:0,moving:0})
})
const active={playing:true,running:true,focused:true,visible:true}
const event=(code,timeStamp,extra={})=>({code,timeStamp,isTrusted:true,repeat:false,...extra})
const empty={x:0,z:0,fast:false,jump:false,use:false,dash:null}
test('real engine control session maps default movement, jump/use and one directional gesture; no paused tick input',()=>{
  const input=createStudioControlProfile()
  assert.deepEqual(input.consumeTick(),empty)
  input.context(active)
  input.keyDown(event('KeyW',0));input.keyDown(event('ShiftRight',1));input.keyDown(event('Space',2));input.keyDown(event('KeyE',3))
  assert.deepEqual(input.consumeTick(),{x:0,z:1,fast:true,jump:true,use:true,dash:null})
  assert.deepEqual(input.consumeTick(),{x:0,z:1,fast:true,jump:false,use:false,dash:null})
  input.keyUp(event('KeyW',30))
  assert.deepEqual(input.keyDown(event('KeyW',90)).gesture,{action:'dash',direction:[0,1]})
  assert.deepEqual(input.consumeTick().dash,[0,1]);assert.equal(input.consumeTick().dash,null)
  assert.equal(input.context({...active,running:false}).neutralize,true)
  assert.deepEqual(input.consumeTick(),empty)
  input.keyDown(event('KeyA',100))
  input.context(active)
  assert.equal(input.keyDown(event('KeyW',110,{repeat:true})).accepted,false)
  assert.equal(input.keyDown(event('KeyA',120,{repeat:true})).accepted,false)
  assert.deepEqual(input.consumeTick(),empty)
  input.keyUp(event('KeyA',121));input.keyUp(event('KeyW',122));input.keyUp(event('ShiftRight',123))
  input.keyDown(event('KeyW',140));assert.equal(input.consumeTick().z,1)
  assert.equal(input.keyDown(event('KeyV',150)).camera,true)
  assert.equal(input.keyDown(event('KeyV',151,{repeat:true})).camera,false)
  const reserved=input.keyDown(event('KeyW',155,{ctrlKey:true}))
  assert(reserved.reserved&&reserved.neutralize&&!reserved.accepted)
  assert.deepEqual(input.consumeTick(),empty)
})
test('pointer loss, hidden/focus loss and exploration disable gestures without changing physics',()=>{
  const input=createStudioControlProfile(undefined,{dashEnabled:false})
  input.context(active)
  assert.deepEqual(input.pointerDown(0,{locked:false}),{capture:true,fire:false})
  input.pointerUp(0);assert.equal(input.pointerLock(true).result,'acquired')
  assert.deepEqual(input.pointerDown(0,{locked:true}),{capture:false,fire:true})
  assert.deepEqual(input.lookDelta(100,-50,{locked:true}),{yaw:.24,pitch:.12})
  input.keyDown(event('KeyW',10));input.keyUp(event('KeyW',50));input.keyDown(event('KeyW',90))
  assert.equal(input.consumeTick().dash,null)
  assert.deepEqual(input.pointerLock(false),{result:'lost',neutralize:true})
  assert.deepEqual(input.consumeTick(),empty);assert.equal(input.lookDelta(10,10,{locked:true}),null)
  input.context(active)
  assert.deepEqual(input.pointerDown(0,{locked:true}),{capture:false,fire:false})
  input.pointerUp(0);assert.deepEqual(input.pointerDown(0,{locked:true}),{capture:false,fire:true})
  assert.equal(input.context({...active,focused:false}).neutralize,true)
  assert.deepEqual(input.consumeTick(),empty)
  input.context(active)
  assert.equal(input.keyDown(event('KeyW',120,{repeat:true})).accepted,false)
  input.keyUp(event('KeyW',121));input.keyDown(event('KeyW',150))
  assert.equal(input.consumeTick().z,1)
  assert.equal(input.context({...active,visible:false}).neutralize,true)
  assert.deepEqual(input.consumeTick(),empty)
})

test('focus loss while already paused forgets physical latch; an inactive pointer press must release',()=>{
  const input=createStudioControlProfile()
  input.context(active);input.keyDown(event('KeyD',0))
  input.context({...active,running:false})
  input.context({...active,running:false,focused:false})
  input.context(active)
  // The release occurred outside the viewport; a fresh key press re-arms.
  input.keyDown(event('KeyD',300));assert.equal(input.consumeTick().x,1)
  input.context({...active,running:false})
  assert.deepEqual(input.pointerDown(0,{locked:true}),{capture:false,fire:false})
  input.context(active);assert.deepEqual(input.pointerDown(0,{locked:true}),{capture:false,fire:false})
  input.pointerUp(0);assert.deepEqual(input.pointerDown(0,{locked:true}),{capture:false,fire:true})
  assert.throws(()=>createStudioControlProfile(undefined,{dashEnabled:'yes'}),/Perfil/)
})
