import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actor,humans } from './body-rig.mjs'
import { characterWorld } from '../engine/src/character-controller.js'
import { rigidWorld } from '../engine/src/rigid-bodies.js'
import { humanoidBody,createIntentBody } from '../engine/src/articulation/public.js'

const field={step:1,resolution:16,height:()=>0}
function setup(options={}){
  const physics=rigidWorld(field,options),character=characterWorld(field,{splitSupport:true})
  character.sync([])
  const actors=[]
  function spawn(id){
    const {rig,parent,clips}=actor(),recipe=humanoidBody(rig)
    recipe.recovery={strength:1,seconds:8,slope:.8}
    recipe.segments[1].joint.swing=[[-.45,.45],[-.4,.4]]
    const body={x:id-1,y:0,z:0,r:.21,yaw:Math.PI,grounded:true,moving:0,vy:0}
    const pose=humans.groundActionMotion(rig,clips,{floor:field.height})
    const model=createIntentBody({id,rig,recipe,physics,character,body,
      place:b=>{
        assert.equal(model.dynamic,false,'KCC cannot adopt a live rig')
        assert.equal(physics.hasArticulation(id),false)
        parent.position.set(b.x,b.y+b.support,b.z)
      }})
    function sample(b,dt){pose(dt,b,{walking:b.moving>.025})}
    const agent={model,body,rig,tick:input=>model.step(input,sample)}
    actors.push(agent)
    return agent
  }
  return {physics,spawn,dispose(){
    for(const a of actors){a.model.dispose();a.rig.skeleton.dispose()}
    assert.equal(physics.articulatedCount,0)
    assert.equal(physics.articulatedJoints,0)
    character.dispose()
    physics.dispose()
  }}
}
const push=(serial,z=5)=>({impact:{serial,segment:'pelvis',impulse:{x:0,y:0,z}}})

test('fixed order admission, independent joint and body budgets, consumed edges and teardown',()=>{
  for(const options of [{bodyLimit:14},{jointLimit:13}]){
    const host=setup(options)
    try{
      const a=host.spawn(1),b=host.spawn(2)
      assert.equal(a.tick(push(1)).event,'accepted')
      assert.equal(b.tick(push(1)).event,'capacity')
      assert.equal(host.physics.articulatedCount,14)
      assert.equal(host.physics.articulatedJoints,13)
      host.physics.step()
      a.model.dispose()
      a.model.dispose()
      assert.equal(b.tick(push(1)).impacts,0)
      assert.equal(b.tick(push(2)).impacts,1)
      host.physics.step()
      assert.equal(b.tick(push(2)).impacts,1)
    }finally{host.dispose()}
  }
})

test('distance, host lock and malformed pushes never transfer ownership or replay',()=>{
  const host=setup()
  try{
    const a=host.spawn(1)
    assert.equal(a.tick({...push(1),distance:55}).event,'distance')
    assert.equal(a.tick({...push(2),locked:true}).event,'locked')
    assert.equal(a.tick(push(2)).impacts,0)
    assert.throws(()=>a.tick(push(3,Infinity)),/event/)
    assert.equal(a.tick({...push(3),important:true,distance:55}).event,'accepted')
    host.physics.step()
    const at={...a.body}
    for(let i=0;i<4;i++){a.tick({locked:true,z:1});host.physics.step()}
    assert.deepEqual(a.body,at)
    assert.equal(a.model.state.owner,'rapier')
  }finally{host.dispose()}
})

test('support, impulse, sleep and assisted return preserve the world pelvis at KCC transfer',()=>{
  const host=setup()
  try{
    const a=host.spawn(1),phases=new Set()
    let snap=Infinity
    for(let i=0;i<700;i++){
      const root=a.rig.bones.pelvis
      const before=root.getWorldPosition(root.position.clone()),was=a.model.dynamic
      a.tick({recover:true,...(i>=36?push(1,100):{})})
      if(was&&!a.model.dynamic)snap=before.distanceTo(root.getWorldPosition(before.clone()))
      host.physics.step()
      phases.add(a.model.frame?.state??a.model.frame?.mode)
    }
    assert.equal(a.model.state.impacts,1)
    assert.ok(phases.has('falling')&&phases.has('resting')&&phases.has('rising'),[...phases].join(','))
    assert.ok(snap<1e-5,String(snap))
    assert.equal(a.model.state.returns,1)
    assert.equal(a.model.state.owner,'kcc')
  }finally{host.dispose()}
})
