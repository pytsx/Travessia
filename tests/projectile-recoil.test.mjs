import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {createCameraImpact,projectileRecoil,followCamera} from '@travessia/engine/graphics'
import {castCameraImpulse} from '../games/divina-comedia/src/cast-camera.js'

const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z
const north={x:0,y:0,z:-23}
test('actual projectile velocity defines backward impulse, arbitrary heading; validates profile',()=>{
  for(const travel of [north,{x:10,y:-2,z:-5},{x:0,y:23,z:0}]){
    const e=projectileRecoil(travel)
    assert(Math.abs(Math.hypot(e.direction.x,e.direction.y,e.direction.z)-1)<1e-12)
    assert(dot(e.direction,travel)/Math.hypot(travel.x,travel.y,travel.z)<-.95)
    assert.equal(e.strength,.58)
  }
  for(const bad of [undefined,{x:0,y:0,z:0},{x:NaN,z:2},{x:Number.MAX_VALUE,y:0,z:Number.MAX_VALUE}])
    assert.equal(projectileRecoil(bad),null)
  for(const bad of [{strength:1.1},{strength:0},{strength:NaN},{lift:1}])
    assert.equal(projectileRecoil(north,bad),null)
})
test('accepted release dispatches once, back then exact return without overshoot or FOV/actor mutation',()=>{
  const basis={rank:1,heavy:false,yaw:0,pitch:0,travel:north,projectile:true}
  const masses=[]
  for(const heavy of [false,true]){
    const body=Object.freeze({x:0,y:0,z:0,yaw:0,pitch:0,moving:0})
    const solve=createCameraImpact({maxTranslation:.23,maxRotation:.06})
    const cam=new T.PerspectiveCamera(73,1,.045,365)
    const follow=followCamera(cam,{distance:3.36,response:6,fov:73})
    const opts={body,eye:1.67,third:false,aimDistance:10}
    follow.update(.01,opts);const base=cam.position.clone()
    const q=castCameraImpulse('fire',{...basis,heavy})
    solve.impulse(q.direction,q.strength)
    assert.equal(solve.sample().z,0,'no pre-release displacement')
    const series=[]
    for(let i=0;i<180;i++){
      follow.update(1/60,{...opts,impact:solve.update(1/60)})
      series.push(cam.position.z-base.z)
      assert.equal(cam.fov,73)
    }
    const peak=Math.max(...series),i=series.indexOf(peak)
    assert(peak>(heavy?.14:.10)&&peak<.18)
    assert(i<6,'fast backward punch')
    assert(series.every(x=>x>=-1e-10),'never advance beyond baseline')
    assert(series.slice(i+1).every((x,j)=>x<=series[i+j]+1e-12),'smooth return, no ringing')
    assert(cam.position.distanceTo(base)<1e-9)
    masses.push(peak)
    for(const third of [false,true]){
      follow.reset();follow.update(1,{...opts,third})
      const idle=cam.position.clone()
      solve.impulse(q.direction,q.strength);const effect=solve.update(.06)
      follow.update(.06,{...opts,third,impact:effect})
      assert(cam.position.z>idle.z,'both perspectives recoil')
      follow.update(.06,{...opts,third,impact:effect,motion:false})
      assert(cam.position.distanceTo(idle)<1e-9)
      solve.reset()
    }
    solve.impulse(q.direction,q.strength)
    follow.update(.06,{...opts,impact:solve.update(.06),obstacles:[{x:0,z:.28,halfX:1,halfZ:.02,bottom:0,top:3}]})
    assert(cam.position.z<=.031,'existing obstruction sweep limits recoil')
  }
  assert(masses[1]>masses[0]*1.27,'charged release visually stronger')
})
test('actual emitted projectile selects generic profile, non-projectile cast retains personality',()=>{
  const input={rank:1,heavy:false,yaw:0,pitch:0,travel:north}
  const current=castCameraImpulse('fire',{...input,projectile:true})
  const previous=castCameraImpulse('fire',input)
  assert(current.strength>previous.strength*2)
  assert.deepEqual(castCameraImpulse('a-future-projectile',{...input,projectile:true}),current)
  assert.equal(castCameraImpulse('a-future-area',input),null)
  assert(castCameraImpulse('ice',input).direction.y<-.9)
  assert(castCameraImpulse('pull',input).direction.z<0)
  assert.equal(castCameraImpulse('fire',{...input,projectile:true,travel:null}),null)
})
