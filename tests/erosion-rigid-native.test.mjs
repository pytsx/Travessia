import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '../engine/src/living-environment.js'
import {genesisRecipe} from '../engine/src/world-genesis.js'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {prepareCharacters} from '../engine/src/character-controller.js'

await prepareCharacters()
const json=value=>JSON.parse(JSON.stringify(value))
const site={x:-11,z:11.5}
function document(erosion){
 return {...blank(),relief:'hills',amplitude:2.1,
  environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
  ecology:{...territory(42),genesis:genesisRecipe({...genesisRecipe(),age:100000,erosion}),biome:'humid',
   strokes:[{kind:'raise',points:[[16,12]],radius:10,strength:1,softness:.4,erase:false}]}}
}
const slope=(f,x,z)=>Math.max(Math.abs(f.height(x+.25,z)-f.height(x-.25,z)),Math.abs(f.height(x,z+.25)-f.height(x,z-.25)))/.5
function drop(field,y,saved){
 const before=field.heights.slice(),simulation=rigidWorld(field,{restoreBodies:saved!==undefined})
 try{
  simulation.add({id:1,shape:'box',...site,y,halfX:.25,halfZ:.25,height:.5,mass:1,
   dynamic:true,solid:true,...(saved===undefined?{}:{state:saved})})
  const admitted=simulation.capture(1)
  if(saved!==undefined)assert.deepEqual(admitted,saved,'exact accepted native capture before stepping')
  for(let tick=0;tick<(saved===undefined?180:60);tick++)simulation.step()
  const pose=simulation.pose(1),state=simulation.capture(1),ground=field.height(pose.x,pose.z)
  assert(simulation.supported(1),'actual native rigid support, not a sampled placement')
  assert(state.sleeping)
  assert(Math.hypot(pose.x-site.x,pose.z-site.z)<.03,'settled within same terrain site')
  assert(Math.abs(pose.y-ground)<.08,'body bottom near the actual native terrain surface')
  assert.deepEqual(field.heights,before,'body dynamics cannot rewrite formation geometry')
  return {admitted,pose,state,ground}
 }finally{simulation.dispose()}
}
test('historical terrain erosion changes actual rigid support and native saved pose reopens on its own formation',()=>{
 const aDoc=validate(document(0)),bDoc=validate(document(1))
 assert.deepEqual({...aDoc,ecology:{...aDoc.ecology,genesis:{...aDoc.ecology.genesis,erosion:1}}},bDoc)
 const a=makeWorld(aDoc).field,b=makeWorld(bDoc).field
 assert.deepEqual(a.ecology.climate.recipe,b.ecology.climate.recipe)
 const grounds=[a.height(site.x,site.z),b.height(site.x,site.z)]
 assert(!a.ecology.protectedAt(site.x,site.z)&&!b.ecology.protectedAt(site.x,site.z))
 assert(Math.max(slope(a,site.x,site.z),slope(b,site.x,site.z))<.1)
 assert(grounds[1]-grounds[0]>.5,'causal erosion must change the actual unprotected substrate')
 assert.notEqual(a.genesis.sampleAt(site.x,site.z).delta,b.genesis.sampleAt(site.x,site.z).delta)
 const y=Math.max(...grounds)+1
 const A=drop(a,y),B=drop(b,y)
 assert.deepEqual(A.admitted,B.admitted,'same absolute starting body state on both formations')
 assert(B.pose.y-A.pose.y>.5)
 assert(Math.abs((B.pose.y-A.pose.y)-(B.ground-A.ground))<.02)
 for(const [doc,field,receipt] of [[aDoc,a,A],[bDoc,b,B]]){
  const reopened=makeWorld(validate(json(doc))).field
  assert.deepEqual(reopened.heights,field.heights)
  assert.deepEqual(reopened.genesis.grid,field.genesis.grid)
  const resumed=drop(reopened,y,json(receipt.state))
  assert.deepEqual(resumed.pose,receipt.pose)
  assert.deepEqual(resumed.state,receipt.state)
 }
 console.log('GE96_EROSION_RIGID_NATIVE',JSON.stringify({site,grounds,bodyBottom:[A.pose.y,B.pose.y],
  nativeGround:[A.ground,B.ground],ownRestoreExact:true,role:'native rigid API on authored formation'}))
})
