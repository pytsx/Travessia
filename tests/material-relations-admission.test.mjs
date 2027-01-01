import test from 'node:test'
import assert from 'node:assert/strict'
import {surfacePool} from '../engine/src/pbr-surfaces.js'
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {responsiveSurface,materialSiteAt} from '../engine/src/material-relations.js'
import {territory,livingEnvironment} from '../engine/src/living-environment.js'
import {terrainGrid} from '../engine/src/terrain.js'

function native(biome){
 const field=terrainGrid(32,128,()=>0)
 field.ecology=livingEnvironment({field,recipe:{...territory(42),biome},extent:32,readOnlyBed:true})
 return field
}
const capture=view=>({water:view.inputs.water.value.toArray(),moss:view.inputs.moss.value})
const expected=(field,position)=>{
 const {moisture,rain,sediment,wear,moss}=materialSiteAt(field,position.x,position.z)
 return {water:[moisture,rain,sediment,wear],moss}
}

test('same-coordinate field replacement admits only the successful native ecology observation',async()=>{
 const A=native('arid'),B=native('humid'),position={x:1,z:2}
 // Actual Studio viewport supplies a live field callback, rather than
 // permanently associating each receiver with a single world.
 let current=A,failedAt=null,reads=0
 const real=B.ecology
 B.ecology={get revision(){return real.revision},sample(k,x,z){
  reads++;if(k===failedAt)throw Error('injected authority read fault')
  return real.sample(k,x,z)
 }}
 const pool=surfacePool(),lease=pool.acquire(materialCatalogue['moss-schist'].recipe,0)
 const view=responsiveSurface(lease,{field:()=>current,position})
 try{
  await view.ready
  const initialMaps=[view.material.map,view.material.normalMap,view.material.roughnessMap]
  view.material.onBeforeRender()
  const old=capture(view)
  assert.deepEqual(old,expected(A,position))
  const target=expected(B,position)
  assert.notEqual(old.water[0],target.water[0])
  assert.notEqual(old.moss,target.moss)
  assert.equal(A.ecology.revision,B.ecology.revision)
  for(const channel of ['exposure','moss','moisture','sediment']){
   current=A;view.material.onBeforeRender()
   assert.deepEqual(capture(view),old)
   current=B;failedAt=channel
   assert.throws(()=>view.material.onBeforeRender(),/injected authority read fault/)
   assert.deepEqual(capture(view),old)
   failedAt=null
   const before=reads
   view.material.onBeforeRender()
   assert(reads>before,'native authority must be read again after failed replacement')
   assert.deepEqual(capture(view),target)
   const sampled=reads
   view.material.onBeforeRender()
   assert.equal(reads,sampled,'unchanged successful key remains cached')
   assert.deepEqual(capture(view),target)
  }
  assert.deepEqual([view.material.map,view.material.normalMap,view.material.roughnessMap],initialMaps)
  // Native environmental clock remains the only authority; a later
  // committed revision is read once, without a fabricated material clock.
  real.advanceDays(1,'rain')
  view.material.onBeforeRender()
  assert.deepEqual(capture(view),expected(B,position))
  position.x=4;view.material.onBeforeRender()
  assert.deepEqual(capture(view),expected(B,position))
 }finally{view.dispose();lease.release();pool.dispose()}
})
