import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '../engine/src/living-environment.js'
import {genesisRecipe} from '../engine/src/world-genesis.js'
import {materialSiteAt} from '../engine/src/material-relations.js'

const json=value=>JSON.parse(JSON.stringify(value))
function document(erosion){
 return {...blank(),relief:'hills',amplitude:2.1,
  environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
  ecology:{...territory(42),genesis:genesisRecipe({...genesisRecipe(),age:100000,erosion}),biome:'humid',
   strokes:[{kind:'raise',points:[[16,12]],radius:10,strength:1,softness:.4,erase:false}]}}
}
const keys=['moisture','sediment','wear','moss']
function samples(field,points){
 return points.map(([x,z])=>{
  const live=field.ecology,history=field.genesis.sampleAt(x,z),observed=materialSiteAt(field,x,z)
  // These are normalized site observations, not a conserved mass ledger.
  // The live sediment already contains history and must not add it again.
  for(const key of ['moisture','sediment','moss'])assert.equal(observed[key],live.sample(key,x,z),key)
  assert.equal(observed.wear,Math.min(1,history.wear/.16)*live.sample('exposure',x,z))
  assert.equal(observed.rain,0,'historical site projection is not a live rain event')
  return observed
 })
}
function differences(A,B){
 return Object.fromEntries(keys.map(key=>[key,{count:A.filter((s,i)=>s[key]!==B[i][key]).length,
  max:Math.max(...A.map((s,i)=>Math.abs(s[key]-B[i][key])))}]))
}
test('historical erosion changes actual native site state, shared live projection and own cold checkpoint',()=>{
 const ad=validate(document(0)),bd=validate(document(1))
 assert.deepEqual({...ad,ecology:{...ad.ecology,genesis:{...ad.ecology.genesis,erosion:1}}},bd)
 const a=makeWorld(ad).field,b=makeWorld(bd).field
 assert.deepEqual(a.ecology.climate.recipe,b.ecology.climate.recipe)
 const points=[]
 for(let x=-24;x<=24;x+=3)for(let z=-24;z<=24;z+=3){
  assert.equal(a.ecology.protectedAt(x,z),b.ecology.protectedAt(x,z))
  if(!a.ecology.protectedAt(x,z))points.push([x,z])
 }
 assert(points.length>=237)
 const A=samples(a,points),B=samples(b,points),initial=differences(A,B)
 assert(initial.sediment.count>points.length*.8&&initial.sediment.max>.2)
 assert(initial.wear.count>points.length*.8&&initial.wear.max>.1)
 assert(initial.moisture.count>points.length*.8&&initial.moisture.max>.05)
 assert(initial.moss.count>points.length*.8&&initial.moss.max>.05)
 const pre=[a.heights.slice(),b.heights.slice()]
 a.ecology.advanceDays(3,'rain');b.ecology.advanceDays(3,'rain')
 assert.deepEqual(a.heights,pre[0]);assert.deepEqual(b.heights,pre[1])
 const after=[samples(a,points),samples(b,points)],final=differences(...after)
 assert(final.sediment.count>points.length*.8&&final.wear.count>points.length*.8)
 assert(final.moisture.max>.02&&final.moss.max>.02)
 const saved=[a.ecology.checkpoint(),b.ecology.checkpoint()]
 assert.throws(()=>makeWorld(validate(json(bd)),json(saved[0])),/incompatível/i)
 for(const [i,[doc,field]] of [[ad,a],[bd,b]].entries()){
  const restored=makeWorld(validate(json(doc)),json(saved[i])).field
  assert.deepEqual(restored.heights,field.heights)
  assert.deepEqual(restored.genesis.grid,field.genesis.grid)
  assert.deepEqual(restored.ecology.checkpoint(),saved[i])
  assert.deepEqual(samples(restored,points),after[i])
  field.ecology.advanceDays(1,'rain');restored.ecology.advanceDays(1,'rain')
  assert.deepEqual(restored.ecology.checkpoint(),field.ecology.checkpoint())
  assert.deepEqual(samples(restored,points),samples(field,points))
 }
 console.log('GE98_EROSION_MATSTATE_NATIVE',JSON.stringify({sites:points.length,initial,final,ownRestoreExact:true,foreignRejected:true}))
})
