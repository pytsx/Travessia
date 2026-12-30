import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {landscape} from '../studio/authoring/landscape.js'
import {campaignData,campaignWorld,campaignVisit,checkCampaign,sceneDoc} from '../studio/campaign.js'
import {studioTransition} from '../studio/scene-transition.js'
import {createStudioNavigationProbe} from '../studio/navigation.js'
import {history} from '../studio/history.js'
const edit=(doc,type,extras={})=>authorChapter(doc,{type,id:'course-project',title:'Caminho',chapter:'Norte',...extras})
export function route(){
 const d=blank()
 landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6})
 edit(d,'start')
 const z=d.playerSpawn.z
 edit(d,'mission',{mission:{when:'reach',title:'Cruzar',x:0,z:z-20,radius:1.5,reward:'Chave'}})
 edit(d,'append',{chapter:'Outra margem',location:'bridge'})
 edit(d,'mission',{chapter:'Outra margem',mission:{when:'reach',title:'Chegar',x:0,z:z-30,radius:1,reward:'Selo'}})
 edit(d,'open',{scene:d.bridgeCourse.from})
 validate(d)
 return d
}
test('um vale editável em duas direções sem duplicar as entidades no JSON',()=>{
 const d=route(),c=d.bridgeCourse
 assert.equal(d.campaign.collection.documents[1].world.sharedWith,c.from)
 d.entities.push({id:1,kind:'block',x:6,z:5,y:0,scale:1,yaw:0,solid:true})
 const second=campaignWorld(campaignData(d),c.to)
 assert.equal(second.entities[0].id,1)
 second.entities[0].x=7
 edit(second,'open',{scene:c.from})
 assert.equal(second.entities[0].x,7)
 const doc=campaignData(second)
 checkCampaign(doc)
 assert.equal(sceneDoc(doc.document,c.to).world.entities[0].x,7)
 assert.throws(()=>edit(d,'course',{course:{start:3,end:2,sign:-1}}))
 assert.throws(()=>edit(d,'course',{course:{ahead:0}}))
 const corrupt=structuredClone(d)
 corrupt.campaign.collection.documents[1].world.entities=[]
 assert.throws(()=>validate(corrupt),/margem/)
})
test('iluminar ambas saídas partilha um orçamento e não perde luz ao trocar margem, salvar ou desfazer',()=>{
 const d=route(),{from,to}=d.bridgeCourse
 const user={id:'exit-light',kind:'point',color:0x334455,intensity:1,range:4,position:{x:3,y:1,z:5}}
 d.localLights={version:1,lights:[user]}
 const h=history(d,{load:validate,validate}),before=h.document
 h.edit(draft=>edit(draft,'style',{light:true}))
 const after=h.document,ids=['exit-light','exit-light-'+from,'exit-light-'+to]
 function check(world){
  const data=campaignData(world)
  for(const id of [from,to]){
   const w=sceneDoc(data.document,id).world
   assert.deepEqual(w.localLights.lights.map(l=>l.id),ids)
   assert.deepEqual(w.localLights.lights[0],user)
   assert.deepEqual(w.localLights.lights.slice(1).map(l=>l.position.z).sort((a,b)=>a-b),[-24,-14])
  }
 }
 check(after);h.undo();assert.deepEqual(h.document,before);h.redo();assert.deepEqual(h.document,after)
 h.edit(draft=>edit(draft,'open',{scene:to}));check(h.document)
 const reopened=validate(JSON.parse(JSON.stringify(h.document)));check(reopened)
 edit(reopened,'style',{light:true});check(reopened)
 assert.deepEqual(reopened,h.document)
 edit(reopened,'open',{scene:from});check(reopened)
})
test('orçamento excedido rejeita acabamento de toda a campanha sem alterar o documento ou histórico',()=>{
 for(const margin of ['from','to']){
  const d=route(),c=d.bridgeCourse
  edit(d,'open',{scene:c[margin]})
  d.localLights={version:1,lights:Array.from({length:3},(_,n)=>({id:'user-'+n,kind:'point',color:0xffffff,intensity:1,range:4,position:{x:n,y:1,z:5}}))}
  const original=structuredClone(d)
  assert.throws(()=>edit(d,'style',{light:true}),/budget/)
  assert.deepEqual(d,original)
  const h=history(d,{load:validate,validate}),before=h.document
  assert.throws(()=>h.edit(draft=>edit(draft,'style',{light:true})),/budget/)
  assert.deepEqual(h.document,before);assert.equal(h.canUndo,false);assert.equal(h.canRedo,false)
 }
})
test('Recast liga as cabeceiras do tabuleiro nativo em ambos os sentidos',async()=>{
 const d=route(),{field}=makeWorld(d)
 const nav=await createStudioNavigationProbe(d.navigation,{field,entities:[],colliders:[],extent:48,clearSegment:()=>true})
 try{
   for(const [a,b] of [[d.navigation.start,d.navigation.end],[d.navigation.end,d.navigation.start]]){
     const r=nav.route(a,b)
     assert.ok(r.distance>=19&&r.distance<24,JSON.stringify(r))
   }
 }finally{nav.dispose()}
})
test('preparação e ida e volta só com apoio no tabuleiro, uma única recompensa',async()=>{
 const d=route(),c=d.bridgeCourse,{field}=makeWorld(d),v=campaignVisit(campaignData(d))
 const stream=studioTransition(d,{segmentObject:()=>({}),segmentVisibility(){}})
 const body={x:0,z:d.playerSpawn.z,grounded:true}
 await stream.start(body.z,body)
 const walk=async z=>{
   body.z=z;stream.update(z,body);await new Promise(resolve=>setImmediate(resolve));stream.update(z,body)
   assert.equal(v.step(body,null,null,stream,field),undefined)
 }
 await walk(c.center-10);assert.equal(v.id,c.from)
 await walk(c.center+10)
 for(const n of [-1,1,-1])for(let i=-10;i<=10;i++)await walk(c.center+i*n)
 assert.equal(v.id,c.to);assert.equal(v.region,c.to)
 await walk(c.center+11);assert.equal(v.region,c.from)
 assert.deepEqual(v.items,['Chave'])
 assert.ok(stream.state().visited>=5)
 stream.dispose()
})

import {characterPreset,configureSpell,releaseCharacter} from '../studio/encounter-panel.js'
import {encounter} from '../studio/encounter.js'
import {simulate} from '../studio/world.js'
import hands from '../engine/examples/hand-sequence.json' with {type:'json'}
function quest(){
 const d=route()
 for(const [id,x,z,role] of [[1,2,5,'guide'],[2,0,3,'enemy']]){
   const actor={id,x,z,y:0,scale:1,kind:'actor',yaw:0,solid:true}
   d.entities.push(actor)
   characterPreset(d,actor,role,role==='guide'?{line:'Aceita?'}:{response:'chase'})
 }
 configureSpell(d,{name:'Luz',cost:12,cooldown:.4,damage:36,range:7},hands)
 d.mission={...d.mission,when:'talk',actor:1,opponent:2}
 return validate(d)
}
test('o diálogo, a vitória e a ponte formam uma missão no mesmo mundo',()=>{
 const d=quest(),v=campaignVisit(campaignData(d)),terrain=makeWorld(d)
 const sim=simulate(d,terrain),c=encounter(d),body={x:0,z:6,grounded:true}
 try{
  const step=()=>v.step(body,c,null,null,terrain.field)
  assert.throws(()=>releaseCharacter(d,2),/missão/)
  step();v.choose('2');step();step()
  assert.match(v.message,/adiada/)
  assert.ok(v.dormant(2))
  assert.equal(v.stage,'event')
  step();v.choose('1');step()
  assert.equal(v.stage,'duel')
  assert.equal(v.dormant(2),false)
  const proxy=sim.claimNpcPose(2)
  assert.equal(sim.clearSegment({x:0,y:2,z:5},{x:0,y:2,z:1}),false)
  for(const n of [54,18,0]){
    assert.equal(c.hit(2,2),true)
    step()
    assert.equal(c.health(2),n)
    assert.equal(v.stage,n?'duel':'exit')
  }
  assert.equal(sim.retireActor(1),false)
  assert.ok(sim.retireActor(2))
  assert.equal(sim.clearSegment({x:0,y:2,z:5},{x:0,y:2,z:1}),true)
  assert.equal(sim.colliders(true).some(e=>e.id===2),false)
  assert.equal(sim.interactionSocket(2),null)
  assert.equal(sim.positions()[1].retired,true)
  proxy.dispose()
  assert.equal(d.entities[1].character.life,90)
  assert.deepEqual(v.items,[])
  d.mission.opponent=1
  assert.throws(()=>validate(d))
 }finally{sim.dispose();c.dispose()}
})

import {actorSpec} from '../studio/world.js'
import {observers} from '../studio/authoring/behavior.js'
import {compileLibrary} from '../studio/authoring/library.js'
import {playerActions} from '../studio/authoring/performance.js'
import {createStudioPlayerSceneBinding} from '../studio/player-scene-binding.js'
import {createNpcPatrolSession} from '../studio/authoring/moving-npc.js'

test('retomada nativa durante o duelo preserva atributos, operações únicas, memória, posição, revisão e autoria',async()=>{
 const world=quest(),data=campaignData(world),original=JSON.stringify(world)
 const saves=new Map(),storage={getItem:k=>saves.get(k),setItem:(k,v)=>saves.set(k,v),removeItem:k=>saves.delete(k)}
 const first=campaignVisit(data,{storage}),stale=campaignVisit(data,{storage})
 const terrain=makeWorld(world),{field}=terrain,lib=compileLibrary(world,actorSpec.actions)
 const player={x:0,z:4.85,y:0,yaw:0,pitch:0,r:.36,grounded:true}
 async function live(saved){
   const sim=simulate(world,terrain,null,saved),combat=encounter(world,saved?.combat)
   const actions=playerActions(lib.performance,{canFire:()=>true,fire:()=>({})},saved?.actions)
   const watch=observers(lib,world,sim,field,actorSpec.actions,saved?.observers)
   const view=createStudioPlayerSceneBinding({sim,field,document:world})
   const patrol=await createNpcPatrolSession(world,{sim,field,physics:view.physics,extent:48,saved:saved?.patrol})
   return {sim,combat,actions,watch,patrol,dispose(){patrol.dispose();view.releasePhysics();watch.dispose();actions.dispose();combat.dispose();sim.dispose()}}
 }
 const a=await live()
 let checkpoint
 try{
   const step=()=>first.step(player,a.combat,null,null,field)
   step();first.choose('1');step()
   for(let tick=1;tick<=75;tick++){
     a.watch.step(player);a.patrol.step(player)
     a.combat.step(player,a.watch.intents,a.sim,field,a.patrol)
   }
   assert.equal(a.combat.health('player'),92)
   assert.equal(a.combat.checkpoint().authority.tick,75)
   assert.deepEqual(a.combat.checkpoint().cooldowns,[[2,76]])
   assert.ok(a.actions.start('cast'))
   assert.throws(()=>a.actions.checkpoint())
   for(let i=0;i<48;i++)a.actions.step()
   assert.ok(a.combat.hit(2,2))
   checkpoint={time:1,player,objects:{},combat:a.combat.checkpoint(),actions:a.actions.checkpoint(),observers:a.watch.checkpoint(),patrol:a.patrol.checkpoint()}
   assert.ok(first.save(checkpoint))
   assert.equal(stale.save(checkpoint),false)
   assert.match(stale.message,/Outra janela/)
 }finally{a.dispose()}
 const restored=campaignVisit(data,{storage,restore:true})
 assert.equal(restored.stage,'duel')
 assert.deepEqual(restored.resume,JSON.parse(JSON.stringify(checkpoint)))
 const b=await live(restored.resume)
 try{
   assert.equal(b.combat.health(2),54)
   assert.equal(b.combat.health('player'),92)
   assert.deepEqual(b.combat.checkpoint(),checkpoint.combat)
   assert.equal(b.actions.inspect().resource,88)
   assert.deepEqual(b.watch.checkpoint(),checkpoint.observers)
   assert.deepEqual(b.patrol.checkpoint(),checkpoint.patrol)
   b.watch.step(player);b.patrol.step(player)
   b.combat.step(player,b.watch.intents,b.sim,field,b.patrol)
   assert.equal(b.combat.health('player'),84)
   assert.deepEqual(b.combat.checkpoint().cooldowns,[[2,151]])
   assert.ok(b.combat.hit(2,2));assert.equal(b.combat.health(2),18)
   assert.ok(b.actions.start('cast'))
   for(let i=0;i<48;i++)b.actions.step()
   assert.equal(b.actions.inspect().resource,76)
 }finally{b.dispose()}
 assert.equal(JSON.stringify(world),original)
 world.entities[1].x+=.5
 assert.equal(campaignVisit(campaignData(world),{storage,restore:true}).resume,undefined)
 const [key]=saves.keys(),bad=JSON.parse(saves.get(key))
 bad.payload.runtime.player.z=100
 saves.set(key,JSON.stringify(bad))
 const rejected=campaignVisit(data,{storage,restore:true})
 assert.equal(rejected.resume,undefined)
 assert.equal(rejected.save(checkpoint),false)
 assert.equal(saves.get(key),JSON.stringify(bad))
})

test('objeto físico retorna no mesmo estado do Rapier sem alterar sua origem',()=>{
 const d=blank()
 d.entities.push({id:1,kind:'ball',x:0,z:0,y:1,solid:true,yaw:0,scale:1})
 const terrain=makeWorld(validate(d)),a=simulate(d,terrain)
 let objects
 try{
   a.push(1,3,0)
   for(let i=0;i<20;i++)a.step(1/60)
   objects=a.saveObjects()
   assert.ok(objects[1].translation.x>0)
 }finally{a.dispose()}
 const b=simulate(d,terrain,null,{objects,patrol:{}})
 try{assert.deepEqual(b.saveObjects(),objects);assert.equal(d.entities[0].x,0)}
 finally{b.dispose()}
})

import {studioInteractions} from '../studio/world-interaction.js'
import {editStudioOperations} from '../studio/operations-authoring.js'
test('operação aceita volta com o interruptor acionado e o objetivo seguinte, sem repetir o evento',()=>{
 const d=blank()
 d.entities.push({id:1,kind:'block',x:0,y:0,z:0,yaw:0,scale:1,solid:true})
 for(const step of [{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Sino'},
     {kind:'reach',x:10,z:2,radius:.6,label:'Pátio'}]){
   d.operations=editStudioOperations(d,{type:'add',step}).recipe
 }
 const sim=simulate(validate(d),makeWorld(d))
 const start=saved=>studioInteractions(sim,{document:d,actor:()=>({x:0,y:.9,z:1.6,yaw:0}),clearSegment:()=>true,canReach:()=>true,saved})
 const a=start()
 try{
   a.step();a.step(true)
   assert.throws(()=>a.checkpoint())
   for(let i=0;i<55;i++)a.step()
   assert.equal(a.status.committed,1)
   const saved=a.checkpoint()
   a.dispose()
   const b=start(saved)
   try{
     b.step();b.step(true)
     assert.deepEqual(b.status.operations.switches,[1])
     assert.equal(b.status.operations.state.goal.kind,'reach')
     assert.equal(b.status.committed,0)
   }finally{b.dispose()}
 }finally{a.dispose();sim.dispose()}
})
