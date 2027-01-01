import test from 'node:test'
import assert from 'node:assert/strict'
import {layout} from '../games/divina-comedia/src/mundo.js'
import {gameSpec} from '../games/divina-comedia/game.js'
import {characterController} from '../engine/src/character-controller.js'
import {spawnCharacter} from '../engine/src/game.js'

const dt=1/60,seeds=[234890,234891,234898],zero={dx:0,dz:0}
function makeColliders(field,obstacles){return obstacles.map(o=>{const bottom=field.height(o.x,o.z);return {id:o,x:o.x,z:o.z,r:o.r,bottom,top:bottom+(o.stepHeight||o.h||1.2)}})}
function nativeBoat(seed,splitSupport=true){
 const {field,obstacles}=layout(1,seed),boat=obstacles.find(o=>o.kind==='boat')
 assert.ok(boat)
 const physics=characterController(gameSpec,field,{resolution:gameSpec.rules.collisionResolution,splitSupport})
 physics.sync(makeColliders(field,obstacles))
 return {field,boat,physics}
}
function physicalWater(f,x,z,time=2,swell=1){const d=f.surface(x)-f.height(x,z),c=Math.max(0,Math.min(1,(d-.01)/.37));return f.surface(x)+f.swell.at(x,z,time,swell)*c*c*(3-2*c)}
function standing(seed,splitSupport){
 const {field:f,boat,physics}=nativeBoat(seed,splitSupport)
 try{
  const p=spawnCharacter(gameSpec,{x:boat.x,z:boat.z,y:1.6})
  for(let i=0;i<100;i++)physics.step(p,dt,zero)
  assert.equal(p.grounded,true);assert.ok(p.support>1.19)
  assert.ok(splitSupport?p.y===0:Math.abs(p.y-p.support)<1e-10)
  const feet=f.height(p.x,p.z)+(splitSupport?p.support:p.y)
  assert.ok(feet>physicalWater(f,p.x,p.z)+.3)
  assert.ok(f.submerged({x:p.x,z:p.z,y:0},2,1)>.5,'legacy ground is genuinely wet')
  assert.equal(f.submerged(p,2,1),0);assert.deepEqual(f.drift(p,2,dt,1),zero)
  const x=p.x,z=p.z
  for(let i=0;i<100;i++)physics.step(p,dt,f.drift(p,2+i*dt,dt,1))
  assert.ok(Math.hypot(p.x-x,p.z-z)<1e-5)
  return {seed,splitSupport,feet,water:physicalWater(f,x,z),support:p.support,delta:Math.hypot(p.x-x,p.z-z)}
 }finally{physics.dispose()}
}
test('native Aqueronte boat dry support has no current in both KCC conventions across three seeds and fresh rebuilt maps',()=>{
 for(const seed of seeds){
  const a=standing(seed,true),b=standing(seed,false)
  assert.ok(Math.abs(a.feet-b.feet)<2e-5)
  const original=layout(1,seed).field
  // Reconstruct from persisted map recipe identity, not a saved support
  // offset. The campaign never saves an occupied boat as a dry anchor.
  const checkpoint=JSON.parse(JSON.stringify({chapter:1,seed}))
  layout(1,(seed+1)>>>0)
  assert.notEqual(layout(checkpoint.chapter,checkpoint.seed).field,original)
  assert.deepEqual(standing(checkpoint.seed,true),a)
  console.log(JSON.stringify({split:a,nonSplit:b}))
 }
})
test('real Aqueronte jump from wet ground onto unmounted boat stops passive river drift',()=>{
 const {field:f,boat,physics}=nativeBoat(234890,true)
 try{
  const p=spawnCharacter(gameSpec,{x:boat.x-2.8,z:boat.z})
  for(let i=0;i<60;i++)physics.step(p,dt,zero)
  assert.ok(p.grounded&&f.submerged(p,0,1)>.1)
  for(let i=0;i<65;i++)physics.step(p,dt,{jump:i===0,dx:i<28?2.5*dt:0,dz:0})
  assert.ok(p.grounded&&p.support>1.18&&p.y===0)
  assert.ok(f.height(p.x,p.z)+p.support>physicalWater(f,p.x,p.z)+.3)
  const from={x:p.x,z:p.z},legacy=f.drift({x:p.x,z:p.z,y:0},2,dt,1)
  assert.ok(legacy.dx>.008)
  assert.equal(f.submerged(p,2,1),0)
  for(let i=0;i<100;i++)physics.step(p,dt,f.drift(p,2+i*dt,dt,1))
  assert.ok(Math.hypot(p.x-from.x,p.z-from.z)<1e-5)
  console.log({legacyDriftPerTick:legacy,actualPassiveDisplacement:Math.hypot(p.x-from.x,p.z-from.z)})
 }finally{physics.dispose()}
})
test('unchanged legacy wet, airborne, bridge and frozen observations and single support offset parity',()=>{
 for(const seed of seeds){
  const f=layout(1,seed).field,ice=layout(3,seed).field
  for(const x of [-25,-16,12,26]){
   const z=f.river(x)
   for(const t of [0,.37,2.1])for(const y of [0,.05,.3,.9,1.2]){
    const p={x,z,y},v=f.submerged(p,t,1),d=f.drift(p,t,dt,1)
    const depth=f.surface(x)-f.height(x,z),c=Math.max(0,Math.min(1,(depth-.01)/.37))
    const old=y>.95||depth<=0||f.bridge(x,z)||f.bank(x,z)>1?0:Math.max(0,depth+f.swell.at(x,z,t,1)*(c*c*(3-2*c))-y)
    assert.equal(v,old)
    assert.equal(f.submerged({...p,grounded:false,support:2},t,1),v)
    assert.deepEqual(f.drift({...p,grounded:false,support:2},t,dt,1),d)
    assert.equal(f.submerged({...p,grounded:true,support:y},t,1),v)
    assert.equal(f.submerged({...p,y:0,grounded:true,support:y},t,1),v)
   }
   assert.equal(ice.submerged({x,z:ice.river(x),y:0,support:.4,grounded:true},1),0)
   assert.deepEqual(ice.drift({x,z:ice.river(x),y:0,support:.4,grounded:true},1,dt),zero)
  }
  assert.equal(f.submerged({x:0,z:f.crossing,y:0,support:1.2,grounded:true},1),0)
  assert.deepEqual(f.drift({x:0,z:f.crossing,y:0,support:1.2,grounded:true},1,dt),zero)
 }
})
