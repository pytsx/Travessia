import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createPoseClock} from '../engine/src/pose-clock.js'
import {actor,humans} from './body-rig.mjs'
import {createBodySupport,humanoidBody} from '../engine/src/articulation/public.js'
import {characterWorld} from '../engine/src/character-controller.js'
const dt=1/60

test('ordinary presentation remains exact, fixed owner advances actual sampled clock, ordinary reacquires without extra time',()=>{
 const c=createPoseClock()
 assert.equal(c.presentation(22.1),22.1);assert.equal(c.presentation(22.22),22.22)
 let prior=c.time
 for(let i=0;i<50;i++){assert.equal(c.fixed(dt),prior+dt);prior=c.time}
 assert.equal(c.presentation(22.23),prior,'resume does not duplicate elapsed fixed time')
 assert.equal(c.presentation(22.23),prior,'same frame cannot rewind after alignment');assert.ok(Math.abs(c.presentation(22.25)-prior-.02)<1e-12)
 const p=c.time;assert.equal(c.fixed(dt),p+dt);assert.equal(c.presentation(22.26),p+dt)
 assert.throws(()=>c.presentation(22.2),/Invalid/)
 c.reset();assert.equal(c.time,0);assert.equal(c.presentation(12),12);assert.equal(c.fixed(dt),12+dt)
})

test('unrendered pooled physical owner matches previous free actor clock exactly and rejects invalid delta',()=>{
 const c=createPoseClock();let old=0
 for(let i=0;i<1000;i++){old+=dt;assert.equal(c.fixed(dt),old)}
 assert.throws(()=>c.fixed(-.1),/Invalid/);assert.throws(()=>c.fixed(NaN),/Invalid/)
 c.reset();assert.equal(c.fixed(dt),dt)
})


test('campaign prior sample is authoritative instead of slot timestamp or fresh lease clock',()=>{
 const actual=5.0659999999999945,c=createPoseClock(actual)
 assert.equal(c.fixed(dt),actual+dt)
 const t=c.time;assert.equal(c.presentation(3.1826666666666674),t)
 assert.equal(c.fixed(dt),t+dt)
 c.reset();assert.equal(c.fixed(dt),dt)
})

test('real humanoid gait/support reproduces negative time failure, but sampled-clock handoffs and rig reset preserve valid loads',()=>{
 const field={step:1,resolution:16,height:()=>0},character=characterWorld(field,{splitSupport:true});character.sync([])
 const {rig,clips}=actor(),pose=humans.groundActionMotion(rig,clips,{floor:field.height}),recipe=humanoidBody(rig),support=createBodySupport({rig,recipe,surfaces:character.surfaces})
 const prior={x:0,y:0,z:0,moving:2.45,yaw:0,travel:0,grounded:true},next={...prior,x:.03,z:.03,yaw:1.5,travel:1.5}
 const loads=()=>Object.fromEntries(recipe.supports.map((pad,i)=>[pad.bones[2],rig.root.userData.gait.contact(i)]))
 try{
  pose(.12,prior,{walking:true,grounded:true,heading:0});pose(-.1,next,{walking:true,grounded:true,heading:1.5})
  assert.throws(()=>support.sample({loads:loads(),grounded:true,dt,continuous:true}),/Invalid support load/)
  pose.reset();support.reset();const clock=createPoseClock();let last=0
  function take(t,x,z,yaw){const delta=Math.min(.12,t-last);assert.ok(delta>=0);last=t;const b={...prior,x,z,yaw,travel:yaw};pose(delta,b,{walking:true,grounded:true,heading:yaw});const row=loads();assert.ok(Object.values(row).every(v=>Number.isFinite(v)&&v>=0&&v<=1));support.sample({loads:row,grounded:true,dt,continuous:true})}
  take(clock.presentation(1.2),0,0,0)
  for(let i=1;i<=50;i++)take(clock.fixed(dt),i*.03,i*.02,1.5)
  take(clock.presentation(1.21),1.5,1,1.5);take(clock.presentation(1.23),1.53,1.02,1.5)
  pose.reset();clock.reset();last=0;support.reset();take(clock.presentation(5),0,0,0);take(clock.fixed(dt),.03,.03,1.5)
 }finally{character.dispose();rig.skeleton.dispose()}
})
