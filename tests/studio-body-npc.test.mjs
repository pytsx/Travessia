import assert from 'node:assert/strict'
import test from 'node:test'
import { actor,data } from './body-rig.mjs'
import { humanoidBody,validateBody } from '@travessia/engine/articulated-body'
import { npcDocument,fitNpcProfile,compileNpc } from '../studio/body-npc.js'
import { previewHost,previewRecipe } from '../studio/body-preview.js'
import { blank,validate } from '../studio/world.js'
import { saveRecipe,compileLibrary,bindRecipe } from '../studio/authoring/library.js'
import world from '../examples/npc-fisico.json' with {type:'json'}

test('the shipped project is the actor document, data only and replayable with the engine rig',()=>{
  const {rig}=actor()
  try{
    const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,data.man))
    const project=blank()
    saveRecipe(project,'body','npc-fisico',doc)
    assert.deepEqual(JSON.parse(JSON.stringify(project)),world)
    validate(world)
    const plan=compileLibrary(world).byKey.get('npc-fisico').plan
    assert.equal(plan.duration,13)
    assert.equal(plan.recipe.steps[1].action,'wave')
    assert.equal(plan.event.segment,'pelvis')
    assert.equal(plan.event.impulse.z,100)
    validateBody(plan.articulation,rig)
    // An arbitrary actor with an existing gameplay writer must not
    // accept this autonomous reference as an overlay.
    project.entities.push({id:1,kind:'actor'})
    bindRecipe(project,'npc-fisico',1)
    assert.throws(()=>compileLibrary(project),/próprio controle/)
  }finally{rig.skeleton.dispose()}
})

test('reject mixed hosts and invalid anatomical or impulse settings before the live stage',()=>{
  const fixture=world.studioRecipes.items[0].data
  for(const mutate of [
    d=>{d.npc.strength=181},d=>{d.npc.terrain='ice'},d=>{d.npc.recover=1},
    d=>{d.articulation.recovery.ramp=20},d=>{d.articulation.supports[0].halfLength=-1},
    d=>{d.articulation.segments[2].joint.gather=8},d=>{d.articulation.segments[0].mass=0},
    d=>{d.steps[0].action='pickup'},d=>{d.impulse=[1,2,3]},d=>{d.walk=[]},
  ]){
    const input=structuredClone(fixture)
    mutate(input)
    assert.throws(()=>previewRecipe(input))
  }
  const input=structuredClone(fixture)
  input.npc.terrain='steps'
  const host=previewHost(compileNpc(input))
  try{
    assert.equal(host.object,undefined)
    assert.equal(host.solids.length,2)
    assert.deepEqual([0,.8,2].map(z=>host.floor(0,z)),[0,.1,.2])
  }finally{host.dispose()}
})

test('protective reach and loaded recovery are independent portable NPC settings',()=>{
  const fixture=world.studioRecipes.items[0].data
  for(const adaptiveReach of [false,true])for(const bilateralReplant of [false,true]){
    const doc=structuredClone(fixture)
    Object.assign(doc.npc,{adaptiveReach,bilateralReplant})
    const project=blank()
    saveRecipe(project,'body','guard',doc)
    const {npc}=compileLibrary(JSON.parse(JSON.stringify(project))).byKey.get('guard').plan
    assert.equal(npc.bilateralReplant,bilateralReplant)
    assert.equal(npc.adaptiveReach,adaptiveReach)
  }
  for(const bad of [{bilateralReplant:1},{adaptiveReach:1},{automaticStand:true}]){
    assert.throws(()=>compileNpc({...fixture,npc:{...fixture.npc,...bad}}),/NPC/)
  }
})
