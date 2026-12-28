
import test from 'node:test'
import assert from 'node:assert/strict'
import { actor, humans, data } from './body-rig.mjs'
import { MeshBasicMaterial } from 'three'
import { characterWorld } from '@travessia/engine/character-controller'
import { rigidWorld } from '@travessia/engine/rigid-bodies'
import { humanoidBody, fitHumanoidIntentProfile, prepareHumanoidIntentProfile, createIntentBody, validateBody } from '@travessia/engine/articulated-body'

test('host-resolved intent uses exactly one native move and actual displacement, never a second KCC',()=>{
 const field={resolution:16,step:1,height:()=>0}
 const character=characterWorld(field,{splitSupport:true})
 const physics=rigidWorld(field)
 const {parent,rig,clips}=actor()
 const body={x:0,y:0,z:0,yaw:Math.PI,r:.25,grounded:true,vy:0,support:0,moving:0}
 const source=data.man
 const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
 const authored=fitHumanoidIntentProfile(humanoidBody(rig),rig,source)
 const recipe=validateBody(prepareHumanoidIntentProfile(authored,rig,mesh,{rocker:true}),rig)
 const ref=humans.groundActionMotion(rig,clips,{floor:field.height})
 character.sync([{id:1,x:0,z:1.4,r:.3,bottom:0,top:2}])
 let moves=0,refs=0
 const model=createIntentBody({id:1,rig,recipe,character,physics,body,planSteps:true,
   place:b=>parent.position.set(b.x,b.y+b.support,b.z),
   resolveMove:(b,{x,z,dt})=>{moves++;character.step(b,dt,{dx:x*dt,dz:z*dt})}})
 try{
  let last=body.z
  for(let i=0;i<90;i++){
   model.step({z:2.3,turnRate:0},(b,dt)=>{refs++;ref(dt,b,{walking:true,grounded:true,heading:Math.PI});return {foot_l:1,foot_r:1}})
   physics.step()
   assert.equal(moves,i+1)
   assert.equal(refs,i+1)
   assert.ok(Math.abs(model.state.velocity.z-(body.z-last)*60)<1e-8)
   last=body.z
  }
  assert.ok(body.z>.2 && body.z<1.1,'native obstacle stops the host-resolved motion')
  assert.throws(()=>createIntentBody({id:2,rig,recipe,character,physics,body,place(){},resolveMove(){},walkingResponse:true}),/Invalid body host/)
 }finally{model.dispose();physics.dispose();character.dispose();rig.skeleton.dispose();mesh.material.dispose();mesh.geometry.dispose()}
})

test('authorized impact uses the last supported native pose; refusal reaches the same KCC call once',()=>{
 const field={resolution:16,step:1,height:()=>0}
 const character=characterWorld(field,{splitSupport:true}),physics=rigidWorld(field)
 character.sync([])
 const {parent,rig,clips}=actor(),source=data.man
 const body={x:0,y:0,z:0,yaw:Math.PI,r:.25,grounded:true,vy:0,support:0,moving:0}
 const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
 const recipe=validateBody(prepareHumanoidIntentProfile(fitHumanoidIntentProfile(humanoidBody(rig),rig,source),rig,mesh),rig)
 const pose=humans.groundActionMotion(rig,clips,{floor:field.height})
 let moves=0,dispositions=[]
 const model=createIntentBody({id:1,rig,recipe,character,physics,body,impactFirst:true,
   place:b=>parent.position.set(b.x,b.y+b.support,b.z),
   resolveMove(b,{x,z,dt,impactDisposition}){
     moves++;dispositions.push(impactDisposition)
     // Prior native support has not been sampled; fallback remains physical KCC.
     character.step(b,dt,{dx:x*dt+(impactDisposition==='unsupported'||impactDisposition==='capacity'?.07:0),dz:z*dt})
   }})
 function sample(b,dt){pose(dt,b,{action:'idle',walking:false,grounded:true,heading:Math.PI});return {foot_l:1,foot_r:1}}
 const edge={serial:1,segment:recipe.root,impulse:{x:0,y:0,z:100}}
 try{
  model.step({impact:edge},sample);physics.step()
  assert.equal(moves,1)
  assert.ok(['unsupported','capacity'].includes(dispositions[0]))
  assert.ok(Math.abs(body.x-.07)<1e-5)
  assert.equal(model.state.impacts,0)
  for(let i=0;i<24;i++){model.step({impact:edge},sample);physics.step()}
  assert.equal(model.state.impacts,0,'repeated refused edge must not acquire later')
  assert.ok(model.frame.contacts.some(c=>c.planted))
  const count=moves
  model.step({impact:{...edge,serial:2}},(b,dt)=>{sample(b,dt);return {foot_l:0,foot_r:0}})
  physics.step()
  assert.equal(model.state.owner,'rapier')
  assert.equal(model.state.impacts,1)
  assert.equal(moves,count,'no KCC on the physical acquisition tick')
  assert.equal(physics.articulatedJoints,recipe.segments.length-1)
  for(let i=0;i<3;i++){model.step({impact:{...edge,serial:2}},sample);physics.step()}
  assert.equal(model.state.impacts,1)
  assert.equal(moves,count)
 }finally{model.dispose();assert.equal(physics.articulatedJoints,0);physics.dispose();character.dispose();rig.skeleton.dispose();mesh.geometry.dispose();mesh.material.dispose()}
})
