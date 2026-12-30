import hands from '../engine/examples/hand-sequence.json' with {type:'json'}
import test from 'node:test'
import assert from 'node:assert/strict'
import {characterPreset,configureSpell} from '../studio/encounter-panel.js'
import {blank,validate,makeWorld,simulate} from '../studio/world.js'
import {encounter} from '../studio/encounter.js'

test('perfil vinculado e dano por contato real consomem vida uma vez e respeitam alcance',()=>{
 const d=blank()
 d.entities.push({id:1,kind:'actor',x:0,y:0,z:0,yaw:0,scale:1,solid:true})
 characterPreset(d,d.entities[0],'enemy')
 configureSpell(d,{name:'Luz',cost:12,cooldown:.4,damage:36,range:7},hands)
 const sim=simulate(validate(d),makeWorld(d)),c=encounter(d)
 try{
  assert.equal(c.hit(1,9),false)
  sim.fire({x:0,y:1,z:5},{x:0,y:0,z:-1},20,0,(id,range)=>{assert.ok(range<5&&range>4);c.hit(id,range)})
  for(let i=0;i<60;i++)sim.step(1/60)
  assert.equal(c.health(1),54)
  assert.equal(d.entities[0].character.life,90)
 }finally{sim.dispose();c.dispose()}
})
