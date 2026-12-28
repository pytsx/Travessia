import test from 'node:test'
import assert from 'node:assert/strict'
import {defaultBoundaryTopology,validateStudioBoundaryTopology,studioBoundaryMarkers,createStudioBoundaryTopology,resolveStudioBoundaryStep} from '../studio/boundary-authoring.js'
import {blank,makeWorld,studioSpec,validate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {characterController} from '@travessia/engine/character-controller'
test('author one JSON boundary pair, exact round-trip and actual two spans; invalid/sector/indoor explicit',()=>{
 const recipe=validateStudioBoundaryTopology(JSON.parse(JSON.stringify(defaultBoundaryTopology)),{extent:32})
 assert.deepEqual(recipe,defaultBoundaryTopology);assert.equal(studioBoundaryMarkers(recipe,32).length,6)
 assert.deepEqual(studioBoundaryMarkers(recipe,32).map(({x,z})=>[x,z]),[[31.5,-3],[31.5,0],[31.5,3],[-31.5,-3],[-31.5,0],[-31.5,3]])
 assert.equal(validateStudioBoundaryTopology(undefined,{extent:128,sector:true}),undefined)
 assert.throws(()=>validateStudioBoundaryTopology(recipe,{extent:128,sector:true}),/setores/)
 assert.throws(()=>validateStudioBoundaryTopology(recipe,{extent:32,outdoor:false}),/exterior/)
 const invalid=structuredClone(recipe);invalid.pairs[0].a.center=31
 assert.throws(()=>validateStudioBoundaryTopology(invalid,{extent:32}),/Abertura/)
})
test('neutral Studio host same native Rapier support, blocked destination and a reversible authorable pair',()=>{
 const doc=blank(),{field}=makeWorld(doc),motion=characterController(studioSpec,field,{splitSupport:false}),recipe=validateStudioBoundaryTopology(defaultBoundaryTopology,{extent:32}),loop=createStudioBoundaryTopology(recipe,field)
 const p={x:31.62,y:0,z:0,r:.38,grounded:true,yaw:Math.PI/2,pitch:0,vx:2,vz:0,vy:0}
 try{
  motion.sync([{id:'wall',x:-31.46,z:0,r:1,bottom:0,top:2}])
  const move=(dx)=>{const previous={x:p.x,z:p.z};motion.step(p,1/60,{dx,dz:0});return resolveStudioBoundaryStep(loop,p,{previous,delta:{x:dx,z:0},eligible:true,physics:motion,height:1.8})}
  assert.equal(move(.07),null);assert.ok(p.x>31);assert.equal(loop.revision,0)
  motion.sync([]);assert.ok(move(.07));assert.ok(p.x< -31)
  for(let i=0;i<30&&loop.blockedGate;i++)move(.07)
  assert.equal(loop.blockedGate,null)
  for(let i=0;i<50&&loop.revision<2;i++)move(-.07)
  assert.equal(loop.revision,2);assert.ok(p.x>31);assert.equal(p.yaw,Math.PI/2);assert.ok(p.grounded)
 }finally{motion.dispose()}
})

test('world document validator accepts and round-trips authored topology without enabling it on legacy or sector documents',()=>{
 const doc={...blank(),environment:{...environmentDefaults,mode:'outdoor'},boundaryTopology:structuredClone(defaultBoundaryTopology)}
 assert.deepEqual(validate(JSON.parse(JSON.stringify(doc))),doc)
 assert.equal(validate(blank()).boundaryTopology,undefined)
 assert.throws(()=>validate({...doc,worldSize:256}),/setores/)
 assert.throws(()=>validate({...doc,environment:{...environmentDefaults}}),/exterior/)
})

test('real exported f32 destination seam has consistent native footprint support, not a fabricated field support',()=>{
 const doc=blank(),{field}=makeWorld(doc),motion=characterController(studioSpec,field,{splitSupport:false}),recipe=structuredClone(defaultBoundaryTopology)
 recipe.pairs[0].b.center=1.5;recipe.pairs[0].b.halfWidth=2.5
 const loop=createStudioBoundaryTopology(recipe,field),z=-.0000010253034253500688
 const p={x:31.62,y:0,z,r:studioSpec.character.radius,grounded:true,yaw:Math.PI/2,pitch:0,vx:2,vz:0,vy:0}
 const target={x:-31.48,y:0,z:1.5+z/3*2.5}
 try{
  motion.sync([])
  const previous={x:p.x,z:p.z};motion.step(p,1/60,{dx:.07,dz:0})
  assert.equal(p.x,31.64);assert.equal(p.z,z)
  assert.equal(motion.surfaces.sample(target,.65,.65),null,'actual f32 point-ray miss at the reported exported gate')
  const supported=motion.surfaces.sampleFootprint(target,.65,.65)
  assert.ok(supported&&Math.abs(supported.point.y)<1e-6&&supported.normal.y>.999)
  assert.equal(motion.surfaces.sampleFootprint({x:100,y:0,z:100},.65,.65),null,'unsupported target remains denied')
  motion.sync([{id:'solid',x:target.x,z:target.z,r:1,bottom:.3,top:2}])
  motion.step(p,1/60,{dx:.07,dz:0})
  assert.equal(resolveStudioBoundaryStep(loop,p,{previous,delta:{x:.07,z:0},eligible:true,physics:motion,height:studioSpec.character.height}),null,'actual occupancy is still mandatory')
  assert.equal(loop.revision,0)
  motion.sync([]);motion.step(p,1/60,{dx:.07,dz:0})
  const accepted=resolveStudioBoundaryStep(loop,p,{previous,delta:{x:.07,z:0},eligible:true,physics:motion,height:studioSpec.character.height})
  assert.equal(accepted.revision,1);assert.ok(p.x< -31&&Math.abs(p.z-target.z)<1e-9)
  motion.step(p,1/60,{dx:.02,dz:0});assert.equal(p.grounded,true);assert.ok(Math.abs(p.y)<.001)
 }finally{motion.dispose()}
})
