import test from 'node:test'
import assert from 'node:assert/strict'
import {genesisRecipe} from '@travessia/engine/world-genesis'
import {territory} from '@travessia/engine/living-environment'
import {blank,validate,makeWorld} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {landscape} from '../studio/authoring/landscape.js'

const stroke=(kind,points,radius=8)=>({kind,points,radius,softness:.45,strength:1,erase:false})
function project(){
 const doc={...blank(),relief:'hills',amplitude:1.85,
   environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
   ecology:{...territory(42),biome:'humid',genesis:genesisRecipe()}}
 doc.ecology.strokes.push(stroke('forest',[[-21,4],[-16,-20],[14,-18],[21,-6]],13),
   stroke('river',[[-30,-4],[-13,-2],[0,-6],[8,-4],[20,6],[31,8]],3),
   stroke('meadow',[[0,14],[15,9]]),stroke('marsh',[[9,-5],[15,-1]],5))
 return doc
}
test('preview and offline play use the same terrain, formation, native water, climate and scheduler',()=>{
 const doc=project(),frames=[]
 const {field}=makeWorld(validate(doc),null,null,{genesisFrame:f=>frames.push(f)})
 const {ecology:e,genesis:g}=field
 assert.equal(frames.at(-1),g);assert.equal(frames[0].stage,'relief')
 assert(g.year===240&&frames.length===16)
 assert(e.points.some(o=>o.layer===0)&&e.points.some(o=>o.layer===2))
 assert.equal(e.river,field.riverWater)
 for(const p of e.river.courses[0].path){
   assert(e.river.sample(p.x,p.z).depth>.18)
   assert.equal(g.sampleAt(p.x,p.z).delta,0)
 }
 assert(e.points.every(o=>!e.river.submerged({...o,y:0})))
 const copy=JSON.parse(JSON.stringify(doc))
 const game=makeWorld(copy).field
 assert.deepEqual(game.heights,field.heights);assert.deepEqual(game.genesis.grid,g.grid)
 assert.deepEqual(game.ecology.points,e.points)
 const before=e.checkpoint()
 e.advanceDays(12,'rain');e.advanceDays(7,'dry')
 const saved=e.checkpoint()
 assert.notEqual(before.values,saved.values)
 const resumed=makeWorld(copy,saved).field.ecology
 assert.deepEqual(resumed.checkpoint(),saved)
 e.advanceDays(1,'rain');resumed.advanceDays(1,'rain')
 assert.deepEqual(e.checkpoint(),resumed.checkpoint())
 copy.ecology.genesis.age++
 assert.throws(()=>makeWorld(copy,saved),/incompatível/)
})
test('age controls occupancy and history seeds the existing layers at the coordinates of each parcel',()=>{
 const doc=project(),e=makeWorld(doc).field
 const env=e.ecology
 for(let i=0;i<env.map.n;i++){
  const x=env.map.at(i),z=env.map.at(8),g=e.genesis.sampleAt(x,z)
  for(const k of ['moisture','moss','canopy'])assert.equal(env.sample(k,x,z),Math.fround(g[k]))
 }
 doc.ecology.genesis={...genesisRecipe(),age:0}
 assert.equal(makeWorld(doc).field.ecology.points.length,0)
 doc.ecology.genesis.age=200001
 assert.throws(()=>validate(doc),/gênese/)
})
test('altitude, native manual anchors and protected areas share the ordinary Studio history',()=>{
 const doc=project()
 doc.ecology.strokes=[]
 doc.entities.push({kind:'block',x:-15,z:12,y:0,id:1,scale:1,solid:true,yaw:90})
 const initial=structuredClone(doc);delete initial.ecology
 const plain=makeWorld(initial).field
 doc.ecology.strokes.push(stroke('raise',[[-15,12],[15,12]]),stroke('lower',[[16,-13]]),
  stroke('reserve',[[3,12]],4),stroke('forest',[[2,10]],14))
 const {field}=makeWorld(validate(doc))
 assert.equal(field.height(-15,12),plain.height(-15,12))
 assert.equal(field.height(3,12),plain.height(3,12))
 assert(field.height(14,12)>plain.height(14,12)+2.5)
 assert(field.height(16,-13)<plain.height(16,-13)-2.5)
 assert(!field.ecology.points.some(p=>Math.hypot(p.x-3,p.z-12)<2))
 assert.equal(doc.entities.length,1)
})
test('existing native crossing keeps the deck, the channel and the physical approach intact',()=>{
 const doc=blank()
 landscape(doc,'river',{biome:'dark-forest',width:5.5,amplitude:5})
 const {field:a}=makeWorld(doc)
 doc.ecology={...territory(42),genesis:genesisRecipe()}
 doc.environment={...environmentDefaults,mode:'outdoor',surface:'procedural'}
 const {field:b}=makeWorld(validate(doc))
 assert.equal(a.river(0),b.river(0))
 for(let z=a.crossing-9;z<=a.crossing+9;z+=.25){
  assert.equal(a.height(0,z),b.height(0,z))
  assert.equal(a.depth(0,z),b.depth(0,z))
 }
})
