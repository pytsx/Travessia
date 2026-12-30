import test from 'node:test'
import assert from 'node:assert/strict'
import {landscape} from '../studio/authoring/landscape.js'
import {blank,validate,makeWorld,simulate} from '../studio/world.js'
import {resolvePlayerSpawn} from '../studio/player-spawn.js'
const options={width:6,amplitude:6,biome:'dark-forest',radius:23,count:38,asset:'mixed'}
test('vale, trilha livre, árvores individuais e apoio partem de uma cena vazia',()=>{
 const d=blank()
 for(const tool of ['terrain','river'])landscape(d,tool,options)
 landscape(d,'path',{...options,from:{x:7,z:12},at:{x:7,z:19}})
 const copy=structuredClone(d)
 for(const doc of [d,copy])landscape(doc,'grove',options)
 assert.deepEqual(d,copy)
 assert.equal(d.entities.length,38)
 const terrain=makeWorld(validate(d)),sim=simulate(d,terrain)
 try{
   const {field}=terrain
   assert.ok(d.entities.every(e=>field.bank(e.x,e.z)>=1&&Math.abs(e.x-field.path(e.z))>=3))
   const trees=d.entities.filter(e=>e.trunk)
   assert.ok(trees.length>0)
   assert.equal(sim.colliders().length,trees.length)
   assert.ok(resolvePlayerSpawn(d.playerSpawn,{field,obstacles:sim.colliders()}))
   landscape(d,'arch',{...options,at:{x:0,z:-12}})
   validate(d)
 }finally{sim.dispose()}
})
