import test from 'node:test'
import assert from 'node:assert/strict'
import {createCameraTerrainStability} from '../engine/src/camera-terrain-stability.js'
import {createCameraSlope} from '../engine/src/camera-slope.js'
import {followCamera} from '../engine/src/follow-camera.js'
import * as T from '@travessia/engine/three'
const dt=1/60,flat={x:0,y:1,z:0},incline={x:0,y:Math.cos(.4),z:-Math.sin(.4)}
const body={x:0,z:0,y:0,moving:4.75,grounded:true,yaw:0,pitch:0,travel:0}
test('optional stabilizer limits ground eye, preserves sustained grade and resets on true airborne/cut/vehicle/dash',()=>{
  const f=createCameraTerrainStability()
  for(let i=0;i<120;i++){
    const eye=1.67+i*dt*.85
    const actual=f.update(dt,{...body,z:-i*dt*4.75},{eye,support:incline})
    assert.ok(Math.abs(actual.eye-eye)<=.0800000001)
    if(i===119)assert.ok(Math.abs(actual.eye-eye)<.002,'tracks persistent climb without steady extra lag')
  }
  const spike=f.update(dt,{...body,z:-120*dt*4.75},{eye:3.75,support:incline})
  assert.ok(Math.abs(spike.eye-3.75)<=.0800000001)
  for(const changed of [{grounded:false},{deck:1},{dash:.2}]){
    const a=f.update(dt,{...body,...changed},{eye:4,support:null})
    assert.deepEqual(a,{eye:4,support:null})
  }
  f.update(dt,body,{eye:2,support:flat})
  assert.deepEqual(f.update(dt,{...body,x:25,z:20},{eye:2.05,support:incline}),{eye:2.05,support:incline})
  assert.deepEqual(f.update(.2,body,{eye:3,support:flat}),{eye:3,support:flat})
  assert.deepEqual(f.update(dt,body,{eye:3,support:flat,enabled:false}),{eye:3,support:flat})
  assert.throws(()=>createCameraTerrainStability({maxEyeCorrection:.081}))
  assert.throws(()=>createCameraTerrainStability({groundedHold:.051}))
})
test('support dropout bounded50ms on genuine ground; actual accepted re-entry converges, no stale airborne support',()=>{
  const f=createCameraTerrainStability()
  f.update(dt,body,{eye:2,support:incline})
  for(let i=0;i<3;i++)assert.ok(f.update(dt,body,{eye:2,support:null}).support)
  assert.equal(f.update(dt,body,{eye:2,support:null}).support,null)
  assert.equal(f.update(0,body,{eye:2,support:null}).support,null)
  const newNormal=f.update(dt,body,{eye:2,support:incline}).support
  assert.ok(Math.abs(newNormal.z)<Math.abs(incline.z))
  let n
  for(let i=0;i<60;i++)n=f.update(dt,body,{eye:2,support:incline}).support
  assert.ok(Math.abs(n.z-incline.z)<1e-7)
  assert.equal(f.update(dt,{...body,grounded:false},{eye:2.1,support:null}).support,null)
  assert.deepEqual(f.update(dt,body,{eye:2.15,support:incline}),{eye:2.15,support:incline})
})
test('actual same slope solver retains approved final gain/half roll; bounded transition lag',()=>{
  const original=createCameraSlope({rollGain:.4,maxRoll:Math.PI/16}),candidate=createCameraSlope({rollGain:.4,maxRoll:Math.PI/16}),f=createCameraTerrainStability()
  const support={x:Math.sin(.3),y:Math.cos(.3)*Math.cos(.4),z:-Math.cos(.3)*Math.sin(.4)}
  for(let i=0;i<10;i++){original.update(dt,body,{support:flat});candidate.update(dt,body,{support:f.update(dt,body,{eye:2,support:flat}).support})}
  const baseEnd=[],newEnd=[]
  for(let i=0;i<120;i++){
    baseEnd.push(original.update(dt,body,{support}))
    newEnd.push(candidate.update(dt,body,{support:f.update(dt,body,{eye:2,support}).support}))
  }
  const target=baseEnd.at(-1),settled=newEnd.at(-1)
  assert.ok(Math.abs(settled.pitch-target.pitch)<1e-6&&Math.abs(settled.roll-target.roll)<1e-6)
  const t90=rows=>rows.findIndex(p=>Math.abs(p.pitch)>=Math.abs(target.pitch)*.9)
  const lag=(t90(newEnd)-t90(baseEnd))*dt
  assert.ok(lag>=0&&lag<=.15)
  console.log('stable support slope extra 90% lag',lag,'steady',settled)
})
test('follow eyeTarget only alters terrain eye, keeps raw aim anchor, no authority writes or default change',()=>{
  const profile={eyeResponse:20,fov:73,distance:3.36,response:6,shoulder:.64}
  const camA=new T.PerspectiveCamera(73),camB=new T.PerspectiveCamera(73)
  const a=followCamera(camA,profile),b=followCamera(camB,profile)
  const args={body,eye:1.7,third:false,aimDistance:10,height:()=>0,obstacles:[],slope:{pitch:.04,roll:.03}}
  a.update(dt,args);b.update(dt,{...args,eyeTarget:args.eye})
  assert.deepEqual(camA.position.toArray(),camB.position.toArray())
  assert.deepEqual(camA.quaternion.toArray(),camB.quaternion.toArray())
  const original=structuredClone(body)
  for(let i=0;i<15;i++)b.update(dt,{...args,eyeTarget:1.62})
  assert.ok(camB.position.y<camA.position.y)
  assert.ok(camA.position.y-camB.position.y<=.080000001)
  const rawAnchor=new T.Vector3(0,1.7,-10).project(camB)
  assert.ok(Math.abs(b.presentationAim.x-rawAnchor.x)<1e-9&&Math.abs(b.presentationAim.y-rawAnchor.y)<1e-9)
  assert.deepEqual(body,original)
})
