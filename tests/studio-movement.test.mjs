import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnCharacter, worldInputDirection } from '@travessia/engine'
import { characterController, prepareCharacters } from '@travessia/engine/character-controller'
import { blank, makeWorld, simulate, validate, studioSpec, movementProfile } from '../studio/world.js'
import { createContactCameraImpact } from '@travessia/engine/camera-effects'
import { studioMotion } from '../studio/player-motion.js'

await prepareCharacters()
const dt=1/60
function fixture(profile='action',entities=[]){
  const doc={...blank(),movementProfile:profile,entities},terrain=makeWorld(doc),sim=simulate(doc,terrain,new Map())
  const physics=characterController(studioSpec,terrain.field,{splitSupport:false}),body=spawnCharacter(studioSpec,{z:7})
  const motion=studioMotion(movementProfile(profile))
  function step(input={}){physics.sync(sim.colliders());motion.step(body,dt,input,terrain.field,physics,sim.push);sim.step(dt)}
  return {doc,terrain,sim,physics,body,motion,step,dispose(){physics.dispose();sim.dispose()}}
}
test('saved capability profile is declarative, validated, and old authored worlds retain default behavior',()=>{
  const old=blank();delete old.movementProfile;assert.equal(validate(old),old)
  assert.equal(movementProfile(),movementProfile('action'))
  assert.ok(movementProfile('action').dash)
  assert.equal(movementProfile('explore').dash,null)
  assert.throws(()=>validate({...old,movementProfile:'other'}),/Mundo inválido/)
  assert.throws(()=>movementProfile('other'),/Perfil/)
})
test('native Studio walk and Shift-run have distinct measured velocity; release settles movement',()=>{
  const walk=fixture(),run=fixture()
  try{
    for(let i=0;i<60;i++){walk.step({z:1});run.step({z:1,fast:true})}
    assert.ok(run.body.moving>walk.body.moving*1.45)
    assert.ok(7-run.body.z>(7-walk.body.z)*1.45)
    assert.equal(run.motion.stats.mode,'run')
    for(let i=0;i<60;i++)run.step()
    assert.ok(run.body.moving<.05);assert.equal(run.motion.stats.mode,'idle')
    console.log({walk:walk.body.moving,sprintDistance:7-run.body.z})
  }finally{walk.dispose();run.dispose()}
})
test('all four dash gestures use actual camera-relative heading and bounded native displacement',()=>{
  for(const yaw of [0,Math.PI/2])for(const direction of [[0,1],[-1,0],[0,-1],[1,0]]){
    const f=fixture();try{
      f.body.yaw=yaw;f.step()
      f.motion.request(direction)
      for(let i=0;i<12;i++)f.step()
      const stats=f.motion.stats,d=stats.lastDash,wanted=worldInputDirection(yaw,direction)
      assert.equal(stats.dashCount,1);assert.equal(d.steps,12)
      assert.ok(d.x*wanted.x+d.z*wanted.z>3.4)
      assert.ok(Math.abs(d.x*wanted.z-d.z*wanted.x)<.015)
      assert.ok(Math.hypot(d.x,d.z)<=3.61)
      f.motion.request(direction);f.step();assert.equal(f.motion.stats.dashCount,1,'recovery rejects repeats')
      f.motion.clear(f.body);for(let i=0;i<45;i++)f.step();f.motion.request(direction);f.motion.clear(f.body);f.step();assert.equal(f.motion.stats.dashCount,1,'focus reset clears pending gesture')
    }finally{f.dispose()}
  }
})
test('dash cannot tunnel through an authored solid NPC or write back to the saved world',()=>{
  const actor={id:1,kind:'actor',x:0,y:0,z:4.8,yaw:0,scale:1,solid:true,model:'woman',action:'idle'}
  const f=fixture('action',[actor]),before=JSON.stringify(f.doc)
  try{
    f.step();f.motion.request([0,1]);for(let i=0;i<12;i++)f.step()
    assert.ok(f.body.z>5.05&&f.body.z<6.8,`real blocked z ${f.body.z}`)
    assert.ok(Math.abs(f.motion.stats.lastDash.z)<3.5)
    assert.equal(JSON.stringify(f.doc),before);assert.equal(f.sim.positions()[0].z,actor.z)
  }finally{f.dispose()}
})
test('exploration profile walks/runs without enabling a dash',()=>{
  const f=fixture('explore');try{f.step();f.motion.request([0,1]);for(let i=0;i<12;i++)f.step({z:1,fast:true});assert.equal(f.motion.stats.dashCount,0);assert.ok(f.body.z<7);assert.equal(f.motion.stats.mode,'run')}finally{f.dispose()}
})

test('native Studio contact drives one bounded camera pulse without changing body motion or aim',()=>{
  const actor={id:1,kind:'actor',x:0,y:0,z:4.8,yaw:0,scale:1,solid:true,model:'woman',action:'idle'}
  const a=fixture('action',[actor]),b=fixture('action',[actor])
  const events=[],camera=createContactCameraImpact({profile:{maxTranslation:.10,maxRotation:0},onImpact:e=>events.push(e)})
  let accepted=0,peak=0
  try{
    a.step();b.step();a.motion.request([0,1]);b.motion.request([0,1])
    for(let i=0;i<132;i++){
      const input=i<24?{z:1}: {}
      a.step(input);b.physics.sync(b.sim.colliders());camera.begin()
      b.motion.step(b.body,dt,input,b.terrain.field,b.physics,(id,x,z)=>{
        b.sim.push(id,x,z)
        if(camera.contact(id,x,z,{x:b.body.x,y:b.terrain.field.height(b.body.x,b.body.z)+b.body.y,z:b.body.z,yaw:b.body.yaw,pitch:b.body.pitch??0,kind:'feet'}))accepted++
      })
      const sample=camera.end(dt);b.sim.step(dt);peak=Math.max(peak,sample.z)
      assert.deepEqual(a.body,b.body)
      assert.equal(sample.maxRotation,0)
      assert(Math.hypot(sample.x,sample.y,sample.z)<=1)
    }
    assert.equal(accepted,1)
    assert.equal(events.length,1);assert.equal(events[0].targetId,1);assert.equal(events[0].pointKind,'pose-fallback');assert(Object.isFrozen(events[0]))
    assert(peak>.5)
    assert.equal(camera.sample().z,0)
    assert.deepEqual(a.doc,b.doc)
  }finally{a.dispose();b.dispose()}
})
