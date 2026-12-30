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

import {createNpcPatrolSession} from '../studio/authoring/moving-npc.js'
import {createStudioPlayerSceneBinding} from '../studio/player-scene-binding.js'
import {releaseCharacter} from '../studio/encounter-panel.js'
test('a perseguição troca a autoridade de pose, usa a cápsula e só ataca depois de se aproximar',async()=>{
 const d=blank(),e={id:1,kind:'actor',x:0,y:0,z:0,yaw:180,scale:1,solid:true}
 d.entities.push(e)
 characterPreset(d,e,'enemy')
 characterPreset(d,e,'enemy',{response:'chase'})
 assert.equal(d.studioRecipes.links.length,0)
 const terrain=makeWorld(validate(d)),sim=simulate(d,terrain),field=terrain.field
 const view=createStudioPlayerSceneBinding({sim,field,document:d})
 const c=encounter(d),body={x:0,y:0,z:5,r:.36}
 const session=await createNpcPatrolSession(d,{sim,field,physics:view.physics})
 try{
  for(let i=0;i<220;i++){
    session.step(body,c.defeated);sim.step(1/60)
    c.step(body,null,sim,field,session)
    if(i<60)assert.equal(c.health('player'),100)
  }
  const end=sim.positions()[0]
  assert.ok(end.z>3&&end.z<4.3,JSON.stringify(end))
  assert.ok(c.health('player')<100)
  releaseCharacter(d,1)
  assert.equal(d.npcPatrols,undefined)
 }finally{session.dispose();view.releasePhysics();sim.dispose();c.dispose()}
})
