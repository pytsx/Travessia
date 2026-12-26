import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { createCameraImpact } from '@travessia/engine'
import { followCamera } from '@travessia/engine/graphics'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { prepareCampaignLink, adoptCampaignLink } from '../src/campaign-bridge-state.js'
import { playerImpact, playerImpactProfile, playerHitProfile, hitAim } from '../src/player-impact.js'
import { createPlayerCameraImpact } from '../src/player-camera-impact.js'
const dt=1/60, norm=p=>Math.hypot(p.x,p.y,p.z)
const make=()=>{const g=new Game({...fresh('Impacto forte',true),seeds:{0:234890}});g.mode='play';return g}
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)

test('accepted hit is a temporary, deterministic aim condition; target, free projectile and compensation follow it',()=>{
  const g=make(),p=g.p,old=g.alive[0],alternate=g.alive[1]
  Object.assign(p,{x:0,z:28,yaw:0,pitch:0,y:0,support:0,grounded:true})
  g.obstacles=[];g.friends=[];g.mobs=[]
  // A real side hit, not a fake input. Force direction is +X away from source.
  const hp=p.hp;g.hurt({x:-2,z:p.z,hp:100},24)
  assert.equal(p.hp,hp-24);assert.equal(g.effectiveAim().yaw,0,'impulse begins continuously, not a teleport')
  for(let i=0;i<4;i++)g.tick(dt,{})
  const effective=g.effectiveAim(),sample=g.hitFocus.sample()
  assert.equal(p.yaw,0);assert.equal(p.pitch,0);assert.ok(effective.yaw>.12&&effective.yaw<playerHitProfile.aimRadians)
  const radius=12
  Object.assign(old,{x:p.x,z:p.z-radius,hp:100})
  Object.assign(alternate,{x:p.x+Math.sin(effective.yaw)*radius,z:p.z-Math.cos(effective.yaw)*radius,hp:100})
  g.mobs=[old];assert.equal(g.aim(20,.051),null,'old focused target falls outside disturbed reticle')
  g.mobs=[old,alternate];assert.equal(g.aim(20,.051),alternate,'reticle selects actual deflected target')
  g.mobs=[];g.shoot(p,null,'fire',24)
  const shot=g.shots.at(-1)
  near(Math.atan2(shot.vx,-shot.vz),effective.yaw)
  near(Math.atan2(shot.vy,Math.hypot(shot.vx,shot.vz)),effective.pitch)
  assert.equal(p.yaw,0);assert.ok(sample.x*sample.maxTranslation>.21,'substantial physical visual recoil')
  g.view.look(p,-effective.yaw,0)
  assert.ok(Math.abs(g.effectiveAim().yaw)<.015,'normal input can compensate')
  const adjusted=p.yaw;g.shots=[]
  for(let i=0;i<180;i++)g.tick(dt,{})
  assert.deepEqual(g.hitFocus.sample(),{x:0,y:0,z:0,maxTranslation:playerHitProfile.maxTranslation,maxRotation:playerHitProfile.maxRotation})
  assert.equal(g.effectiveAim().yaw,adjusted,'returns to user-adjusted heading rather than stale original')
  g.disposeMotion()
})
test('hit force is stronger, cast-only pose is exactly unchanged, combined samples add with smooth bounded recovery',()=>{
  const old=createCameraImpact(playerImpactProfile),hit=createCameraImpact(playerHitProfile),mixed=createPlayerCameraImpact()
  const direction={x:0,y:0,z:1},strength=playerImpact('melee',24,{x:0,z:0},{x:0,z:-1}).strength
  old.impulse(direction,strength);hit.impulse(direction,strength)
  const a=old.update(.06),b=hit.update(.06)
  const ratio=b.z*b.maxTranslation/(a.z*a.maxTranslation)
  assert.ok(ratio>=1.35&&ratio<=1.56,ratio)
  assert.ok(hitAim(b,0,0).pitch>.12)
  const previous=hit.sample();hit.impulse({x:1,z:0},.9);assert.deepEqual(hit.sample(),previous)
  assert.ok(hit.update(.04).x>0)
  const cast=createCameraImpact(playerImpactProfile)
  cast.impulse({x:-1,z:0},.4);mixed.impulse({x:-1,z:0},.4)
  for(let i=0;i<8;i++)assert.deepEqual(mixed.update(dt,null,null),cast.update(dt))
  const combined=mixed.update(dt,hit.sample(),hitAim(hit.sample(),0,0))
  assert.ok(norm(combined)<=1&&combined.aimLock===true)
  for(let i=0;i<300;i++){hit.impulse(direction,1);mixed.impulse(direction,.5);const s=hit.update(dt);assert.ok(norm(mixed.update(dt,s,hitAim(s,0,0)))<=1+1e-12)}
  hit.update(4);assert.equal(norm(mixed.update(4,hit.sample(),hitAim(hit.sample(),0,0))),0)
})
test('effective aim and reticle convergence agree after recoil in 1P/3P, including reduced motion and near wall',()=>{
  const body=Object.freeze({x:0,z:0,y:0,yaw:0,pitch:0,moving:0})
  const hit=createCameraImpact(playerHitProfile),mixed=createPlayerCameraImpact()
  hit.impulse({x:1,z:0},.95)
  const sample=hit.update(.06),aim=hitAim(sample,body.yaw,body.pitch)
  const impact=mixed.update(.06,sample,aim),cam=new T.PerspectiveCamera(73,1,.045,365)
  const follow=followCamera(cam,{distance:3.36,response:6,fov:73,zoom:16})
  const anchor=new T.Vector3(Math.sin(aim.yaw)*Math.cos(aim.pitch),Math.sin(aim.pitch),-Math.cos(aim.yaw)*Math.cos(aim.pitch)).multiplyScalar(10).add(new T.Vector3(0,1.67,0))
  for(const third of [false,true]){
    follow.reset();follow.update(1,{body,eye:1.67,third,yaw:aim.yaw,pitch:aim.pitch,aimDistance:10})
    const normal=cam.position.clone()
    follow.reset();follow.update(1,{body,eye:1.67,third,yaw:aim.yaw,pitch:aim.pitch,aimDistance:10,impact})
    assert.ok(cam.getWorldDirection(new T.Vector3()).dot(anchor.clone().sub(cam.position).normalize())>1-1e-10)
    assert.ok(cam.position.x>normal.x+.1)
  }
  const reduced=mixed.update(0,sample,aim,false)
  assert.equal(norm(reduced),0)
  follow.reset();follow.update(1,{body,eye:1.67,third:false,yaw:aim.yaw,pitch:aim.pitch,aimDistance:10,impact:reduced,motion:false})
  near(cam.position.x,0);assert.ok(cam.getWorldDirection(new T.Vector3()).dot(anchor.clone().sub(cam.position).normalize())>1-1e-10)
  follow.reset();follow.update(1,{body,eye:1.67,third:false,yaw:aim.yaw,pitch:aim.pitch,aimDistance:10,impact,
    obstacles:[{x:.32,z:0,halfX:.03,halfZ:1,bottom:0,top:3}]})
  assert.ok(cam.position.x<=.060001);assert.equal(body.yaw,0)
})

test('seamless adoption retains the same live aiming condition instead of importing the prepared world at rest',()=>{
  const g=new Game({...fresh('Travessia'),origin:'fire',seeds:{0:234890,1:234891}})
  const prepared=prepareCampaignLink(g)
  g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true)
  g.level.dead.push(g.mission.bossId);g.mission.refresh();g.mode='play'
  const p=g.p;Object.assign(p,{x:0,z:-43,yaw:0,pitch:0})
  g.hurt({x:-2,z:-43,hp:100},12)
  g.hitFocus.update(.06)
  const focus=g.hitFocus,aim=g.effectiveAim(),hp=p.hp
  assert.ok(aim.yaw>0)
  adoptCampaignLink(g,prepared.next,prepared.link)
  assert.equal(g.p,p);assert.equal(g.hitFocus,focus);assert.deepEqual(g.effectiveAim(),aim);assert.equal(p.hp,hp)
  g.disposeMotion()
})
