import assert from 'node:assert/strict'
import {test} from 'node:test'
import {actor,humans} from './body-rig.mjs'
import {characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {humanoidBody,createIntentBody} from '../engine/src/articulation/public.js'

const field={step:1,resolution:16,height:()=>0},dt=1/60
const initial=()=>({x:0,y:0,z:0,r:.21,yaw:Math.PI,grounded:true,moving:0,vy:0})
const wall={id:'door',x:0,z:.4,bottom:0,top:2,halfX:2,halfZ:.1}

test('read-only swept adoption leaves actor and ordinary movement untouched, rejects wall and dirty geometry',()=>{
  const c=characterWorld(field,{splitSupport:true}),control=characterWorld(field,{splitSupport:true})
  try{
    const body=initial(),snapshot=structuredClone(body),other=initial()
    // No broadphase/physics advancement hidden in a probe.
    assert.equal(c.probeAdoption(body,dt,{dx:0,dz:1}),null)
    assert.deepEqual(body,snapshot)
    c.sync([wall]);control.sync([wall]);let events=0
    assert.equal(c.probeAdoption(body,dt,{dx:0,dz:1,onContact(){events++},onSupport(){events++}}),null)
    assert.deepEqual(body,snapshot);assert.equal(events,0)
    // Query state cannot contaminate a subsequent ordinary KCC movement or
    // collision event receipt, even with a different scratch capsule radius.
    const witness={...body,r:.37}
    c.probeAdoption(witness,dt,{dx:1,dz:0})
    for(let i=0;i<10;i++){
      const eventsA=[],eventsB=[]
      c.step(body,dt,{dx:.02,dz:.11,onContact:(...a)=>eventsA.push(a),onSupport:n=>eventsA.push(n)})
      control.step(other,dt,{dx:.02,dz:.11,onContact:(...a)=>eventsB.push(a),onSupport:n=>eventsB.push(n)})
      assert.deepEqual(body,other);assert.deepEqual(eventsA,eventsB)
    }
    c.sync([]);control.sync([])
    const before=structuredClone(body),candidate=c.probeAdoption(body,dt,{dx:.08,dz:.12})
    assert.ok(candidate);assert.deepEqual(body,before)
    control.step(other,dt,{dx:.08,dz:.12})
    assert.deepEqual(candidate,other)
  }finally{c.dispose();control.dispose()}
})

test('a real controlled rigid lease denies a closing wall without movement, then commits one accepted probe',()=>{
  const physics=rigidWorld(field),character=characterWorld(field,{splitSupport:true});character.sync([])
  const {rig,parent,clips}=actor(),recipe=humanoidBody(rig)
  recipe.recovery={strength:1,seconds:8,slope:.8};recipe.segments[1].joint.swing=[[-.45,.45],[-.4,.4]]
  const body=initial(),pose=humans.groundActionMotion(rig,clips,{floor:field.height})
  let places=0,moves=0,probes=[]
  const move=character.step,probe=character.probeAdoption
  character.step=(...args)=>{moves++;return move(...args)}
  character.probeAdoption=(b,...args)=>{const before=structuredClone(b),result=probe(b,...args);assert.deepEqual(b,before);probes.push(!!result);return result}
  const model=createIntentBody({id:1,rig,recipe,physics,character,body,
    place:b=>{places++;parent.position.set(b.x,b.y+b.support,b.z)}})
  const sample=(b,dt)=>pose(dt,b,{walking:b.moving>.025})
  try{
    let controlled=false
    for(let i=0;i<700;i++){
      model.step({recover:true,...(i>=36?{impact:{serial:1,segment:'pelvis',impulse:{x:0,y:0,z:100}}}:{})},sample);physics.step()
      if(model.frame?.state==='controlled'&&model.dynamic){controlled=true;break}
    }
    assert.ok(controlled,'real rigid body must become controlled')
    const delta=model.frame.displacement,start=structuredClone(body),beforePlaces=places,beforeMoves=moves
    assert.ok(delta.length()>.1)
    const pelvis=()=>rig.bones.pelvis.getWorldPosition(rig.bones.pelvis.position.clone())
    const root=pelvis()
    character.sync([{...wall,x:body.x+delta.x/2,z:body.z+delta.z/2}])
    model.step({recover:true},sample)
    assert.equal(model.state.owner,'rapier');assert.equal(model.state.recovery,'blocked');assert.equal(model.state.returns,0)
    assert.deepEqual(body,start);assert.equal(places,beforePlaces);assert.equal(moves,beforeMoves)
    assert.deepEqual(probes,[false]);assert.equal(physics.articulatedJoints,recipe.segments.length-1)
    assert.ok(root.distanceTo(pelvis())<1e-8,'denial preserves world pelvis')
    physics.step()
    // A door opens on the next synchronized tick, without changing the
    // rigid body's recovery policy or manually moving it into range.
    character.sync([])
    const before=pelvis()
    assert.equal(model.frame.state,'controlled')
    model.step({recover:true},sample)
    assert.equal(model.state.owner,'kcc');assert.equal(model.state.returns,1)
    assert.deepEqual(probes,[false,true]);assert.equal(moves,beforeMoves);assert.equal(places,beforePlaces+1)
    assert.equal(physics.articulatedJoints,0);assert.ok(before.distanceTo(pelvis())<1e-5)
    physics.step()
    model.step({z:.5},sample);assert.equal(moves,beforeMoves+1);assert.deepEqual(probes,[false,true])
  }finally{model.dispose();physics.dispose();character.dispose();rig.skeleton.dispose()}
})
