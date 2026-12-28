import test from 'node:test'
import assert from 'node:assert/strict'
import {createCameraSlope,followCamera} from '@travessia/engine/graphics'
import {characterWorld,prepareCharacters} from '@travessia/engine/character-controller'
import {terrainSlopeCameraProfile} from '../src/surface-camera.js'
import * as T from '@travessia/engine/three'
const dt=1/60
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,JSON.stringify({a,b}))
const compare=(a,b)=>{
  close(b.pitch,a.pitch)
  // The existing engine snaps recovered sub-1e-7 rad values to exactly zero.
  if(!a.roll||!b.roll)assert.ok(Math.abs(b.roll-a.roll*.5)<1e-7)
  else close(b.roll,a.roll*.5)
}

test('Divina terrain roll is exactly half throughout transitions and saturation; pitch unchanged',()=>{
  const a=createCameraSlope(),b=createCameraSlope(terrainSlopeCameraProfile)
  const body={grounded:true,moving:4.75,yaw:0}
  const support=(x,z)=>{const m=Math.hypot(x,1,z);return {x:-x/m,y:1/m,z:-z/m}}
  for(const [x,z,yaw,moving,grounded,enabled] of [
    [0,0,0,0,true,true],[.25,0,0,0,true,true],[.9,0,0,4.75,true,true],
    [-.9,0,0,7.35,true,true],[0,.9,0,4.75,true,true],[0,-.9,0,4.75,true,true],
    [.65,.5,0,7.35,true,true],[.65,.5,Math.PI/4,4.75,true,true],
    [.65,.5,Math.PI/4,0,true,true],[.65,.5,Math.PI/4,4.75,false,true],
    [.65,.5,Math.PI/4,4.75,true,false],[.65,.5,Math.PI/4,4.75,true,true],
  ]){
    Object.assign(body,{yaw,moving,grounded})
    for(let i=0;i<120;i++)compare(a.update(dt,body,{support:support(x,z),enabled}),b.update(dt,body,{support:support(x,z),enabled}))
  }
  a.reset();b.reset()
  let base,half
  Object.assign(body,{grounded:true,yaw:0,moving:4.75})
  for(let i=0;i<120;i++){
    base=a.update(dt,body,{support:support(1,0)})
    half=b.update(dt,body,{support:support(1,0)})
  }
  assert.ok(Math.abs(base.roll-Math.PI/8)<1e-6)
  assert.ok(Math.abs(half.roll-Math.PI/16)<1e-6)
})

test('native Rapier terrain contact and composed motion/aim/impact stay the same across profiles',async()=>{
  await prepareCharacters()
  const a=createCameraSlope(),b=createCameraSlope(terrainSlopeCameraProfile)
  const world=characterWorld({height:(x,z)=>.65*x+.32*z},{extent:12,resolution:16,bounds:{x:12,z:12},splitSupport:true})
  const body={x:.34,z:.58,y:0,r:.36,vx:0,vz:0,vy:0,grounded:true,yaw:0,pitch:.1,moving:0}
  const ca=new T.PerspectiveCamera(73,16/9,.045,100),cb=ca.clone(),fa=followCamera(ca,{distance:4,response:8,fov:73}),fb=followCamera(cb,{distance:4,response:8,fov:73})
  const gait={x:.01,y:.02,z:.01,pitch:.003,roll:.004}
  const impact={x:0,y:0,z:1,maxTranslation:.07,maxRotation:.02,aimLock:true}
  const tension={x:.02,y:.01,z:0,roll:.02,maxTranslation:.06}
  try{
    world.sync([])
    for(const [vx,vz,yaw] of [[0,0,0],[2,0,0],[-2,0,0],[0,-2,0],[0,2,0],[1,-1,Math.PI/4]]){
      body.vx=vx;body.vz=vz;body.yaw=yaw;body.moving=Math.hypot(vx,vz)
      for(let i=0;i<35;i++){
        let support;world.step(body,dt,{onSupport:n=>support=n})
        assert.ok(body.grounded&&support)
        const state={...body},pa=a.update(dt,body,{support}),pb=b.update(dt,body,{support})
        compare(pa,pb)
        const options={body,eye:1.65,aimDistance:10,third:false,motion:true,gait,impact,tension,obstacles:[]}
        assert.equal(fa.update(dt,{...options,slope:pa}),fb.update(dt,{...options,slope:pb}))
        assert.ok(ca.position.equals(cb.position));assert.equal(ca.fov,73);assert.equal(cb.fov,73)
        const da=ca.getWorldDirection(new T.Vector3()),db=cb.getWorldDirection(new T.Vector3())
        assert.ok(da.distanceTo(db)<1e-12,'pure lateral roll must not change view direction')
        assert.deepEqual(body,state)
        assert.ok([fa.presentationAim?.x,fa.presentationAim?.y,fb.presentationAim?.x,fb.presentationAim?.y].every(Number.isFinite))
      }
    }
  }finally{world.dispose()}
})
