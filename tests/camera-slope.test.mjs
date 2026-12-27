import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {characterWorld,prepareCharacters} from '@travessia/engine/character-controller'
import {createCameraSlope,followCamera} from '@travessia/engine/graphics'
const dt=1/60
const settle=(profile,body,support,yaw=body.yaw)=>{
  let pose
  for(let i=0;i<120;i++)pose=profile.update(dt,body,{support,yaw})
  return pose
}
const normal=(x,z)=>{const l=Math.hypot(x,1,z);return {x:-x/l,y:1/l,z:-z/l}}
test('slope response proportional, signed, direction-dependent, stationary and moving; airborne settles and disabled resets',()=>{
  const body={grounded:true,yaw:0,moving:4.75}
  const profile=createCameraSlope()
  assert.deepEqual(settle(profile,body,normal(0,0)),{pitch:0,roll:0})
  const gentle=settle(profile,body,normal(.2,0)).roll
  const steep=settle(profile,body,normal(.65,0)).roll
  assert(Math.abs(gentle-(Math.atan(.2)-.015)*.8)<1e-6)
  assert(Math.abs(steep-Math.PI/8)<1e-6)
  assert(steep>gentle*2.5)
  assert(settle(profile,body,normal(-.65,0)).roll<-.35)
  assert(settle(profile,body,normal(0,-.45)).pitch>.25)
  assert(settle(profile,body,normal(0,.45)).pitch<-.25)
  assert(Math.abs(settle(profile,body,normal(.65,0),Math.PI/2).pitch-Math.PI/9)<1e-6)
  body.moving=0
  const standing=settle(profile,body,normal(.65,0)).roll
  assert(standing>.1&&standing<steep*.5)
  body.grounded=false
  assert.deepEqual(settle(profile,body,normal(.65,0)),{pitch:0,roll:0})
  body.grounded=true;body.moving=8
  assert(settle(profile,body,normal(.65,0)).roll<=Math.PI/8)
  assert.deepEqual(profile.update(dt,body,{support:normal(.65,0),enabled:false}),{pitch:0,roll:0})
  assert.throws(()=>createCameraSlope({maxRoll:1}))
})
test('actual Rapier final capsule support includes snapped downhill, while observation changes no body or travel',async()=>{
  await prepareCharacters()
  for(const [sx,sz] of [[0,0],[.2,0],[0,-.45],[.65,.1]]){
    const field={height:(x,z)=>sx*x+sz*z}, opts={extent:12,resolution:16,bounds:{x:12,z:12},splitSupport:true}
    const a=characterWorld(field,opts),b=characterWorld(field,opts)
    const p={x:.34,z:.58,y:0,r:.36,vx:0,vz:0,vy:0,grounded:true},q={...p}
    try{
      a.sync([]);b.sync([])
      for(const [vx,vz] of [[0,0],[0,-3],[3,0],[-3,0],[0,3]]){
        p.vx=q.vx=vx;p.vz=q.vz=vz
        let good=0
        for(let i=0;i<45;i++){
          let support
          a.step(p,dt);b.step(q,dt,{onSupport:n=>support=n});assert.deepEqual(q,p)
          assert.equal(q.grounded,true);assert(support)
          const expected=normal(sx,sz)
          if(Math.hypot(support.x-expected.x,support.y-expected.y,support.z-expected.z)<.025)good++
        }
        assert(good>=35,JSON.stringify({sx,sz,vx,vz,good}))
      }
      let support
      a.step(p,dt,{jump:true});b.step(q,dt,{jump:true,onSupport:n=>support=n})
      assert.deepEqual(q,p);assert.equal(q.grounded,false);assert.equal(support,null)
    }finally{a.dispose();b.dispose()}
  }
})
test('slope added after existing sweeps and impact, no translation changes; effective aim projected through actual camera',()=>{
  for(const third of [false,true])for(const motion of [false,true])for(const impact of [undefined,{x:0,y:0,z:1,maxTranslation:.07,maxRotation:.02,aimLock:true}]){
    const body={x:0,z:0,y:0,yaw:.35,pitch:.12,moving:4.75},c0=new T.PerspectiveCamera(70,16/9,.045,100),c1=c0.clone()
    const profile={distance:4,response:8},a=followCamera(c0,profile),b=followCamera(c1,profile)
    const opts={body,eye:1.65,aimDistance:10,third,motion,impact,
      gait:{x:.01,y:.02,z:.01,pitch:.003,roll:.004},
      tension:{x:.02,y:.01,z:0,roll:.02,maxTranslation:.06},obstacles:[{x:0,z:2,r:.5}]}
    assert.equal(a.update(dt,opts),b.update(dt,{...opts,slope:{pitch:.23,roll:-.31}}))
    assert(c0.position.equals(c1.position));assert.equal(c0.fov,c1.fov)
    if(third||!motion){
      assert(c0.quaternion.equals(c1.quaternion));assert.equal(b.presentationAim,null)
    }else{
      assert(c0.quaternion.angleTo(c1.quaternion)>.2)
      const ray=new T.Vector3(Math.sin(body.yaw)*Math.cos(body.pitch),Math.sin(body.pitch),-Math.cos(body.yaw)*Math.cos(body.pitch))
      const point=ray.multiplyScalar(10).add(new T.Vector3(body.x,1.65,body.z)).project(c1)
      assert.deepEqual(b.presentationAim,{x:point.x,y:point.y})
    }
    assert.deepEqual(body,{x:0,z:0,y:0,yaw:.35,pitch:.12,moving:4.75})
  }
})
