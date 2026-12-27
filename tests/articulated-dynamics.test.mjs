import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vector3 } from 'three'
import { rigidWorld, rigidStep as dt } from '../engine/src/rigid-bodies.js'
import { characterWorld } from '../engine/src/character-controller.js'
import { createQuadruped } from '../engine/src/creatures/quadruped.js'
import { createArticulatedBody, quadrupedBody, humanoidBody } from '../engine/src/articulation/public.js'
import { actor,humans } from './body-rig.mjs'
import anatomy from '../tools/creatures/fox.json' with { type:'json' }

const field={height:()=>0,resolution:32,step:.5}
const still=Object.freeze({x:0,y:0,z:0,moving:0,grounded:true,yaw:0})
function animal() {
  const q=createQuadruped({recipe:anatomy,floor:field.height})
  q.apply({actor:still,dt})
  return {rig:q.rig,recipe:quadrupedBody(q.rig,anatomy)}
}
function run(x,z){
  const w=rigidWorld(field), options=animal()
  const a=w.attachBody(options)
  assert.equal(w.articulatedCount,14)
  assert.throws(()=>w.attachBody(options))
  assert.equal(a.handoff(),false)
  assert.throws(()=>a.impact('trunk',{x:NaN,y:0,z}))
  a.impact('trunk',{x,y:0,z})
  let maxGap=0, maxDepth=0, maxTilt=0, self=0
  const states=new Set()
  for(let i=0;i<340;i++) {
    w.step()
    const f=a.frame
    assert.equal(f.joints.length,13)
    assert.ok(f.joints.every(j=>Number.isFinite(j.angle)))
    assert.ok(f.mass>0 && Number.isFinite(f.spin))
    maxGap=Math.max(maxGap,f.gap)
    maxDepth=Math.max(maxDepth,f.penetration)
    maxTilt=Math.max(maxTilt,f.tilt)
    self+=f.selfPairs
    states.add(f.state)
    assert.ok(options.rig.bones.leftForepaw.getWorldPosition(new Vector3()).distanceTo(f.sockets.hand_l)<.00001)
  }
  const f=a.frame
  const result={states:[...states],maxGap,maxDepth,maxTilt,self,center:f.center.toArray(),state:f.state}
  assert.ok(maxGap<.006 && maxDepth<.06)
  if(result.state==='controlled')assert.ok(a.handoff())
  else assert.equal(a.handoff(),false)
  a.dispose()
  assert.equal(w.articulatedCount,0)
  w.dispose()
  return result
}
test('Rapier fixed tick: small disturbance, recovery step, loss of support, rest and deterministic replay',()=>{
  const light=run(.25,1), medium=run(6,24), heavy=run(20,80)
  console.log({light,medium,heavy})
  assert.equal(light.state,'controlled')
  assert.ok(medium.states.includes('stepping'))
  assert.ok(medium.states.includes('controlled'))
  assert.ok(medium.maxDepth<.023)
  assert.ok(heavy.states.includes('falling'))
  assert.equal(heavy.state,'resting')
  assert.ok(heavy.self>0)
  assert.ok(heavy.center[1]<light.center[1]*.5)
  assert.deepEqual(run(20,80),heavy)
  const reverse=run(-25,-65)
  assert.ok(reverse.maxTilt>1)
  assert.ok(reverse.center[2]*heavy.center[2]<0)
})
test('pool rejects invalid input and cleans up joints before world teardown',()=>{
  const w=rigidWorld(field)
  const options=animal()
  assert.throws(()=>w.attachBody({...options,locked:true}))
  assert.equal(w.articulatedCount,0)
  const leases=[]
  for(let i=0;i<8;i++)leases.push(w.attachBody(animal()))
  assert.throws(()=>w.attachBody(animal()),/capacity/)
  leases[3].dispose()
  const reuse=w.attachBody(animal())
  assert.equal(w.articulatedCount,112)
  w.dispose()
  assert.equal(w.articulatedCount,0)
  assert.throws(()=>reuse.impact('trunk',{x:0,y:0,z:0}),/Released/)
})
test('humanoid returns to the existing sampler after small impact, blocks combat and falls under overload',()=>{
  const w=rigidWorld(field),kcc=characterWorld(field)
  kcc.sync([])
  const {rig,clips,parent}=actor()
  const pose=humans.groundActionMotion(rig,clips,{floor:field.height,player:true})
  const body=createArticulatedBody({rig,recipe:humanoidBody(rig),surfaces:kcc.surfaces,physics:w})
  const intent=()=>pose(dt,still,{grounded:true,heading:0})
  for(let i=0;i<24;i++)body.sample(intent)
  assert.equal(body.impact('pelvis',{x:0,y:0,z:-1}),true)
  let recovered=false
  for(let i=0;i<120;i++){
    body.sample(intent)
    w.step()
    if(!body.dynamic)recovered=true
  }
  assert.ok(recovered)
  assert.equal(w.articulatedCount,0)
  body.sample(intent,{locked:true})
  assert.equal(body.impact('pelvis',{x:0,y:0,z:50}),false)
  body.sample(intent)
  assert.ok(body.impact('pelvis',{x:35,y:0,z:100}))
  for(let i=0;i<220;i++){body.sample(intent);w.step()}
  assert.ok(['falling','resting'].includes(body.frame.state))
  assert.ok(body.frame.center.y<.35)
  assert.equal(parent.position.length(),0)
  body.dispose()
  assert.equal(w.articulatedCount,0)
  w.dispose()
  kcc.dispose()
})
