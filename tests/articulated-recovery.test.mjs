import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rigidWorld, rigidStep as dt } from '../engine/src/rigid-bodies.js'
import { createQuadruped } from '../engine/src/creatures/quadruped.js'
import { validateBody, quadrupedBody, humanoidBody } from '../engine/src/articulation/public.js'
import { actor,humans } from './body-rig.mjs'
import anatomy from '../tools/creatures/fox.json' with { type:'json' }

const field={height:()=>0,resolution:32,step:.5}
const still=Object.freeze({x:0,y:0,z:0,moving:0,grounded:true,yaw:0})
function animal() {
  const q=createQuadruped({recipe:anatomy,floor:field.height})
  q.apply({actor:still,dt})
  return {rig:q.rig,recipe:quadrupedBody(q.rig,anatomy)}
}


function fallingBody(human,sign,{mass=1,slope=0,stairs=false}={}){
  const w=rigidWorld({...field,height:(x,z)=>z*slope})
  let entry
  if(human){
    const {rig,clips}=actor()
    const pose=humans.groundActionMotion(rig,clips,{floor:field.height,player:true})
    for(let i=0;i<24;i++)pose(dt,still,{grounded:true,heading:0})
    entry={rig,recipe:humanoidBody(rig)}
  }else entry=animal()
  if(stairs)w.add({id:1,shape:'box',x:0,y:0,z:1.8,halfX:3,halfZ:1.15,height:.065})
  const {recipe,rig}=entry
  recipe.recovery={strength:1,seconds:8,slope:.8}
  recipe.segments[1].joint.swing=[[-.45,.45],[-.4,.4]]
  for(const s of recipe.segments)s.mass*=mass
  const body=w.attachBody(entry)
  body.impact(recipe.root,{x:(human?25:20)*mass,y:0,z:sign*(human?100:80)*mass})
  for(let i=0;i<620 && body.frame?.state!=='resting';i++)w.step()
  return {w,body,recipe,rig}
}

test('native recovery with consent, opposite orientations, scale of mass and joint readback',()=>{
  for(const [human,sign,options] of [[false,-1],[false,1],[true,-1],[true,1],
    [false,1,{mass:.8}],[true,-1,{mass:1.25}],[false,1,{slope:.055}],[true,1,{stairs:true}]]){
    const {w,body,recipe}=fallingBody(human,sign,options)
    try{
      assert.equal(body.frame.state,'resting')
      assert.equal(body.recover(false),false)
      w.step()
      assert.equal(body.frame.state,'resting')
      assert.equal(body.recover(true),true)
      let peak=0,spin=0,i=0
      for(;i<500;i++){
        w.step()
        const f=body.frame
        if(!i)assert.equal(f.state,'rising')
        assert.equal(f.joints[0].axes.length,3)
        for(const [k,j] of f.joints.entries()){
          assert.ok(j.effort<=recipe.segments[k+1].joint.torque+.0001)
          assert.ok(Number.isFinite(j.angle))
        }
        peak=Math.max(peak,f.penetration)
        spin=Math.max(spin,f.spin)
        if(f.state==='controlled')break
      }
      console.log({human,sign,options,peak,spin,ticks:i+1,end:body.frame.state})
      assert.equal(body.frame.state,'controlled')
      assert.ok(peak<.06 && spin<36 && body.frame.contacts.some(c=>c.pad))
      assert.ok(body.handoff())
      assert.equal(w.articulatedCount,0)
    }finally{w.dispose()}
  }
})

test('overhead obstacle blocks rise and invalid joint settings fail before attachment',()=>{
  const {w,body,recipe,rig}=fallingBody(true,1)
  const {x,z}=body.frame.center
  w.add({id:1,shape:'box',x,y:.73,z,halfX:1,halfZ:1,height:1})
  w.step()
  assert.equal(body.recover(true),false)
  assert.equal(body.frame.state,'resting')
  recipe.segments[1].joint.swing[1]=[1,-1]
  assert.throws(()=>validateBody(recipe,rig),/swing/)
  w.dispose()
})

test('revoke consent mid-rise and stop pushing against a wall',()=>{
  const {w,body}=fallingBody(false,-1)
  assert.ok(body.recover(true))
  w.step()
  body.recover(false)
  w.step()
  assert.equal(body.frame.state,'falling')
  for(let i=0;i<600 && body.frame.state!=='resting';i++)w.step()
  assert.equal(body.frame.state,'resting')
  const {x,z}=body.frame.center
  w.add({id:2,shape:'box',x:x+.12,y:.32,z,halfX:.05,halfZ:1,height:2})
  w.step()
  assert.equal(body.recover(true),false)
  w.dispose()
})
