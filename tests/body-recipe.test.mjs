import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {compileHumanBody,controlRange,bodyRecipe,recipeAttributes,validateTopology} from '@travessia/engine/body-factory'
import {defineGame,spawnCharacter} from '@travessia/engine'
import {humanoidBody} from '@travessia/engine/articulated-body'
import {gameSpec} from '../games/divina-comedia/game.js'
import {actors} from '../games/divina-comedia/src/procedural-pilgrim.js'
import {humans} from './body-rig.mjs'

const library=await actors()
test('seed fills only missing controls, JSON round trip and invalid imports',()=>{
  const recipe=bodyRecipe({seed:0,model:'woman'})
  const fixed=bodyRecipe({seed:0,model:'woman',body:{age:50}})
  assert.equal(Object.keys(recipe.body).length,29)
  assert.deepEqual(fixed.body,{...recipe.body,age:50})
  assert.deepEqual(recipe,bodyRecipe(JSON.parse(JSON.stringify(recipe))))
  const body=compileHumanBody(library,fixed)
  assert.equal(body,compileHumanBody(library,JSON.parse(JSON.stringify(fixed))))
  for(const bad of [null,[],{version:2},{seed:1.2},{seed:-1},{seed:2**32},{model:4},{extra:0},
    {body:{age:3}},{body:{bad:0}},{body:{fat:Infinity}},{body:{height:3}},{body:{cheeks:null}}]){
    assert.throws(()=>bodyRecipe(bad))
  }
})
test('one connected surface for both models, topology validation rejects open and disconnected shells',()=>{
  assert.equal(library.man.indices,library.woman.indices)
  validateTopology(library.man)
  const indices=[0,1,2,2,1,3,3,1,0,0,2,3]
  assert.throws(()=>validateTopology({points:Array(12),indices:indices.slice(3)}),/Open/)
  assert.throws(()=>validateTopology({points:Array(24),indices:indices.concat(indices.map(i=>i+4))}),/Disconnected/)
})
test('all extremes compose or undergo a correction, mass and segment volumes follow the skin',()=>{
  for(const model of ['man','woman']){
    const [small,large]=[0,1].map(end=>compileHumanBody(library,{model,body:
      Object.fromEntries(recipeAttributes.map(k=>[k,controlRange(k)[end]]))}))
    assert(small.correction>0)
    assert(small.physics.mass<large.physics.mass)
    assert(small.physics.radius<large.physics.radius)
    for(const b of [small,large]){
      assert(Math.abs(b.recipe.body.height-b.physics.height)<1e-5)
      assert(b.normals.every(Number.isFinite))
      assert.equal(b.indices,library[model].indices)
      assert(Math.abs(Object.values(b.physics.segments).reduce((sum,s)=>sum+s.mass,0)-b.physics.mass)<1e-4)
    }
  }
})
test('same recipe drives spawned capsule, rig, skin weights, pose tracks and articulation',()=>{
  const recipe=bodyRecipe({model:'woman',body:{height:1.61,upperArmLength:-1,forearmLength:.5,muscle:1,fat:1}})
  const spec=defineGame({...gameSpec,character:{...gameSpec.character,bodyRecipe:recipe}})
  const player=spawnCharacter(spec,{x:5})
  const rig=humans.humanCharacter(new Group(),library,spec)
  const {physics,weights,pivots}=rig.source
  assert.equal(player.r,physics.radius)
  assert.deepEqual(player.bodyPhysics.landmarks,physics.landmarks)
  assert.notDeepEqual(weights,library.woman.weights)
  assert(physics.segments.upperarm_l.length<.22)
  assert(physics.segments.lowerarm_l.length>.25)
  const bends=new Set()
  for(let i=3;i<pivots.length;i+=4)if(pivots[i]>0)bends.add(pivots.slice(i-3,i).join(','))
  assert.equal(bends.size,6)
  const segment=humanoidBody(rig).segments.find(s=>s.from==='upperarm_l')
  assert.equal(segment.radius,physics.segments.upperarm_l.radius)
  assert.equal(segment.mass,physics.segments.upperarm_l.mass)
  const first=clip=>clip.tracks.find(t=>t.name==='pelvis.position').values[2]
  assert(Math.abs(first(rig.clips.idle)-first(library.clips.idle)-rig.source.pelvisDelta[2])<1e-5)
  assert.notEqual(rig.clips.idle,library.clips.idle)
})
