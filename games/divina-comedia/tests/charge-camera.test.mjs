import test from 'node:test'
import assert from 'node:assert/strict'
import {createCameraChargeTension} from '@travessia/engine'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {gifts} from '../src/gifts.js'
import {chargeCameraProfiles,chargeCameraState} from '../src/charge-camera.js'
const dt=1/60,norm=s=>Math.hypot(s.x,s.y,s.z)
function arena(id){
 const events=[],g=new Game({...fresh('Carga visual',true),seeds:{0:234890},gifts:{ranks:{[id]:1}}},(type,data)=>events.push({type,data}))
 g.obstacles=[];g.friends=[];g.mobs=[];g.p.hp=45;g.p.pitch=-.12
 const p=g.p,target=g.enemy('guarda',p.x+.4,p.z-4,99);target.hp=target.max=500;target.stun=5;target.wait=10;target.nextPower=g.time+20;g.mobs.push(target)
 assert(g.equip(id))
 return {g,target,events,tension:createCameraChargeTension(chargeCameraProfiles)}
}
const gameplay=({g,target,events})=>({
 p:[g.p.x,g.p.y,g.p.z,g.p.yaw,g.p.pitch,g.p.hp,g.p.mana,g.p.energy,g.p.charge,g.p.cast,g.p.castRank,g.p.castVariant],
 time:g.time,spells:g.data.spells,book:structuredClone(g.book.profile),cd:[...g.book.cooldowns],
 enemy:[target.x,target.z,target.hp,target.stun,target.frozenUntil,target.pulling],
 shots:g.shots.map(s=>[s.x,s.y,s.z,s.vx,s.vy,s.vz,s.damage,s.life,s.rank,s.heavy]),
 castEvents:events.filter(e=>e.type==='cast'),impulses:structuredClone(g.playerImpacts),
})
function sample(fixture,enabled=true){
 const before=gameplay(fixture)
 const result=fixture.tension.update(dt,chargeCameraState(fixture.g,fixture.g.playerImpacts,enabled))
 assert.deepEqual(gameplay(fixture),before,'visual-only routing may not mutate authority')
 return result
}
test('all eight actual charge actions use distinct game-owned profiles; no fake sword charge',()=>{
 assert.deepEqual(Object.keys(chargeCameraProfiles).sort(),Object.keys(gifts).filter(id=>gifts[id].alt).sort())
 assert.equal(Object.keys(chargeCameraProfiles).length,8)
 assert.equal(new Set(Object.values(chargeCameraProfiles).map(JSON.stringify)).size,8)
 assert.equal(Object.hasOwn(chargeCameraProfiles,'sword'),false)
})
test('eight native game actions: canceled, normal, charged, exact gameplay/release impulse and reduced motion',()=>{
 for(const id of Object.keys(chargeCameraProfiles)){
   const a=arena(id),b=arena(id)
   try{
     // Partial authorized charge then actual cancel. No paid cast/event.
     let last=0
     for(let i=0;i<26;i++){
       a.g.tick(dt,{secondary:true});b.g.tick(dt,{secondary:true})
       const x=sample(a);assert.ok(x.strength>=last);last=x.strength
       assert.equal(sample(b,false).strength,0);assert.deepEqual(gameplay(a),gameplay(b))
     }
     assert.ok(last>.2)
     a.g.tick(dt,{});b.g.tick(dt,{})
     const canceled=sample(a);assert(canceled.strength>0&&canceled.strength<last);sample(b,false)
     assert.equal(a.g.data.spells,0);assert.deepEqual(a.g.playerImpacts,[])
     for(let i=0;i<24;i++){a.g.tick(dt,{});b.g.tick(dt,{});sample(a);sample(b,false)}
     assert.equal(norm(a.tension.sample()),0)
     assert.deepEqual(gameplay(a),gameplay(b))
     // Full charge auto-acceptance through the same existing input; both
     // normal/release impulses and damage/cooldown are retained.
     let early=0,late=0
     for(let i=0;i<51;i++){
       a.g.tick(dt,{secondary:true});b.g.tick(dt,{secondary:true})
       const x=sample(a);sample(b,false)
       if(a.g.p.charge>0&&a.g.p.charge<.33)early=Math.max(early,norm(x))
       if(a.g.p.charge>.75)late=Math.max(late,norm(x))
       assert.deepEqual(gameplay(a),gameplay(b))
     }
     assert.ok(late>early*1.8&&late<=chargeCameraProfiles[id].maxTranslation+1e-9,id)
     assert.equal(a.g.data.spells,1,id);assert.equal(a.g.playerImpacts.filter(e=>e.type==='cast').length,1)
     assert.equal(a.tension.sample().strength,0)
     assert.equal(a.g.p.charge,0)
   }finally{a.g.disposeMotion();b.g.disposeMotion()}
   const n=arena(id),off=arena(id)
   try{
     n.g.action('primary');off.g.action('primary')
     assert.equal(n.g.data.spells,1,id);assert.equal(sample(n).strength,0);assert.equal(sample(off,false).strength,0)
     assert.deepEqual(gameplay(n),gameplay(off))
   }finally{n.g.disposeMotion();off.g.disposeMotion()}
 }
})
test('actual unavailable charge (mana, locked action, sword) and action switch cannot inherit tension',()=>{
 const a=arena('fire')
 try{
   a.g.p.mana=0
   for(let i=0;i<12;i++){a.g.tick(dt,{secondary:true});assert.equal(sample(a).strength,0)}
   a.g.p.mana=100
   for(let i=0;i<20;i++){a.g.tick(dt,{secondary:true});sample(a)}
   assert.ok(a.tension.sample().strength>.1)
   assert(a.g.equip('sword'));a.g.tick(dt,{secondary:true})
   assert.equal(a.g.p.charge,0);assert.equal(sample(a).strength,0);assert.equal(a.g.data.spells,0)
   assert(a.g.equip('fire'));assert.equal(sample(a).strength,0)
 }finally{a.g.disposeMotion()}
 const campaign=new Game({...fresh('Bloqueado'),origin:'ice'});campaign.mode='play'
 assert.equal(campaign.equip('fire'),false);const notAvailable=createCameraChargeTension(chargeCameraProfiles)
 for(let i=0;i<4;i++){
   campaign.tick(dt,{secondary:false})
   assert.equal(notAvailable.update(dt,chargeCameraState(campaign,[],true)).strength,0)
 }
 campaign.disposeMotion()
})
