import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,movementProfile,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignWorld,sceneDoc} from '../studio/campaign.js'
import {studioMotion} from '../studio/player-motion.js'
import {createStudioPlayerSceneBinding} from '../studio/player-scene-binding.js'
import {spawnCharacter} from '../engine/src/game.js'
import {history} from '../studio/history.js'
const edit=(d,type,extra={})=>authorChapter(d,{type,id:'movement-profile',title:'Caminho',chapter:'Selva',...extra})
const mission={title:'Chegar',when:'reach',x:0,z:0,radius:1,reward:'Luz'}
function sample(world){
 const t=makeWorld(world),sim=simulate(world,t),binding=createStudioPlayerSceneBinding({sim,field:t.field,document:world})
 const profile=movementProfile(world.movementProfile),body=spawnCharacter(studioSpec,{x:0,z:7}),motion=studioMotion(profile)
 try{
  for(let i=0;i<120;i++)motion.step(body,1/60,{z:1},t.field,binding.physics)
  const travel=7-body.z
  motion.request([0,1]);motion.step(body,1/60,{z:1},t.field,binding.physics)
  return {travel,dashes:motion.stats.dashCount,walk:profile.walk}
 }finally{binding.releasePhysics();sim.dispose()}
}
test('discrete chapter inherits exploration locomotion, remains independently editable and keeps real motion',()=>{
 const initial=blank();initial.movementProfile='explore';initial.model='woman'
 const h=history(initial,{load:validate,validate}),change=(type,extra)=>h.edit(d=>edit(d,type,extra))
 change('start');change('mission',{mission})
 const first=h.document
 change('append',{chapter:'Aqueronte',location:''})
 assert.equal(h.document.movementProfile,'explore');assert.equal(h.document.model,'woman')
 const next=h.document
 h.undo();assert.deepEqual(h.document,first);h.redo();assert.deepEqual(h.document,next)
 change('mission',{chapter:'Aqueronte',mission})
 const data=campaignData(validate(JSON.parse(JSON.stringify(h.document)))),[a,b]=data.collection.order
 const firstSample=sample(sceneDoc(data.document,a).world),secondSample=sample(sceneDoc(data.document,b).world)
 assert.deepEqual(secondSample,firstSample)
 assert.ok(firstSample.travel>4.4&&firstSample.travel<4.6);assert.equal(firstSample.dashes,0)
 // A deliberate independent scene edit still works and is not normalized away.
 h.edit(d=>{d.movementProfile='action'})
 const updated=campaignData(h.document)
 assert.equal(sceneDoc(updated.document,a).world.movementProfile,'explore')
 assert.equal(sceneDoc(updated.document,b).world.movementProfile,'action')
 const faster=sample(sceneDoc(updated.document,b).world)
 assert.ok(faster.travel>9&&faster.travel<9.2);assert.equal(faster.dashes,1)
 h.undo();assert.equal(h.document.movementProfile,'explore')
 assert.equal(campaignWorld(campaignData(h.document),a).movementProfile,'explore')
})
test('legacy omitted profile retains the old default and authored action remains action',()=>{
 for(const mode of [undefined,'action']){
  const d=blank();if(mode===undefined)delete d.movementProfile
  edit(d,'start');edit(d,'mission',{mission});edit(d,'append',{chapter:'Rio'})
  assert.equal(d.movementProfile,'action');validate(d)
 }
})
