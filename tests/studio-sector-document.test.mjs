import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate,worldExtent,defaultBasin} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {createStudioNavigationProbe} from '../studio/navigation.js'
import {rigidWorld} from '@travessia/engine/rigid-bodies'
import {projectTransform} from '../studio/transform.js'
const solid={id:1,kind:'block',x:0,z:0,y:0,scale:3,yaw:0,solid:true}
const navigation={version:1,start:{x:-108,z:-100},end:{x:105,z:101},observer:{yaw:0,range:24,halfAngle:1.35,memory:3}}
const doc={...blank(),worldSize:256,entities:[solid,{...solid,id:2,x:100,z:80}],navigation}
test('explicit static 256m document preserves old defaults and rejects unsupported authority',()=>{
 assert.equal(worldExtent(blank()),32);assert.equal(makeWorld(blank()).field.resolution,128)
 assert.equal(worldExtent(doc),128);assert.equal(makeWorld(validate(JSON.parse(JSON.stringify(doc)))).field.resolution,512)
 assert.throws(()=>validate({...doc,worldSize:64}),/Objeto inválido|Diagnóstico/)
 assert.throws(()=>validate({...doc,worldSize:128}),/Dimensão/)
 assert.throws(()=>validate({...doc,entities:[{...solid,dynamic:true}]}),/estáticos/)
 assert.throws(()=>validate({...doc,entities:[{...solid,kind:'ball'}]}),/estáticos/)
 const wet={...doc,environment:{...environmentDefaults,mode:'outdoor'},water:{...defaultBasin,x:64,z:10}}
 assert.ok(Math.abs(makeWorld(validate(wet)).water.depth(64,10)-.32)<1e-6)
 assert.throws(()=>validate({...wet,water:{...wet.water,x:124}}),/Água inválida/)
 const pose={position:{x:0,y:0,z:0},yaw:0,scale:{x:1,y:1,z:1}}
 assert.equal(projectTransform(solid,'translate',pose,{...pose,position:{x:100,y:0,z:0}},true,124).x,100)
})
test('actual authored global tiled navigation from native static collision host',async()=>{
 const initial=structuredClone(doc),world=makeWorld(doc),sim=simulate(doc,world),physics=rigidWorld(world.field,{extent:128,staticOnly:true});let probe
 try{
  assert.throws(()=>physics.add({id:1,shape:'ball',x:0,y:0,z:0,r:1,height:2,dynamic:true}),/Invalid rigid body/)
  probe=await createStudioNavigationProbe(navigation,{field:world.field,entities:doc.entities,colliders:sim.colliders(),clearSegment:sim.clearSegment,extent:128})
  const route=probe.route();assert.ok(route.points&&route.distance>280);assert.equal(probe.stats().staticSolids,2)
  assert.deepEqual(doc,initial);assert.equal(sim.colliders()[1].x,100)
 }finally{probe?.dispose();physics.dispose();sim.dispose()}
})
