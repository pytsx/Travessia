import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,studioSpec,movementProfile} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {landscape} from '../studio/authoring/landscape.js'
import {campaignData,campaignWorld,campaignVisit,checkCampaign,sceneDoc} from '../studio/campaign.js'
import {campaignOrder} from '../studio/campaign-graph.js'
import {runStore} from '../studio/run-save.js'
import {studioTransition} from '../studio/scene-transition.js'
import {history} from '../studio/history.js'
import {crossingGeometryPlan,crossingCollisionMesh} from '../engine/src/river-crossing.js'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {finishSteps} from '../engine/src/preparation.js'
import {characterController} from '../engine/src/character-controller.js'
import {spawnCharacter} from '../engine/src/game.js'
import {studioMotion} from '../studio/player-motion.js'
const edit=(d,type,extra={})=>authorChapter(d,{type,id:'mixed-bridge-123',title:'Caminhos',chapter:'Escolha',...extra})
const reach=(z,reward)=>({when:'reach',title:'Cruzar',x:0,z,radius:1.5,reward})
const guide={id:1,kind:'actor',x:2,y:0,z:5,solid:true,scale:1,yaw:0,character:{role:'guide',life:80,strike:0,name:'Guia',line:'Escolha a rota.'}}
const mission={title:'Escolha',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Chave',reply:{first:'Rio',second:'Campo',reward:'Folha'}}
function project(){
 const d=blank();d.entities.push(guide);edit(d,'start');edit(d,'mission',{mission});edit(d,'fork',{first:'Vale',second:'Campo'})
 const entry=d.campaign.active,first=d.mission.routes.first,second=d.mission.routes.second,links=campaignData(d).collection
 const from=links.transition(first).to.scene,other=links.transition(second).to.scene
 edit(d,'open',{scene:other});edit(d,'mission',{chapter:'Campo',mission:reach(1,'Fim campo')})
 edit(d,'open',{scene:from});landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6})
 edit(d,'mission',{chapter:'Vale',mission:reach(d.playerSpawn.z-20,'Ponte')})
 const before=structuredClone(d),h=history(d,{load:validate,validate})
 h.edit(w=>edit(w,'append',{chapter:'Outra margem',location:'bridge'}));const to=h.document.campaign.active
 const bridged=structuredClone(h.document);h.undo();assert.deepEqual(h.document,before);h.redo();assert.deepEqual(h.document,bridged)
 h.edit(w=>edit(w,'mission',{chapter:'Outra margem',mission:reach(w.playerSpawn.z-10,'Fim rio')}))
 const active=structuredClone(h.document);edit(active,'open',{scene:entry})
 return {d:active,entry,first,second,from,to,other}
}
const storage=()=>{const map=new Map();return {map,getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
const near={x:0,z:6,y:0,yaw:0,grounded:true},exit={...near,z:1}
test('branch chooses one discrete destination then traverses one native shared bridge, persists path and reward once',async()=>{
 const {d,entry,first,second,from,to,other}=project(),data=campaignData(validate(JSON.parse(JSON.stringify(d))))
 checkCampaign(data);assert.equal(data.document.topology,'graph');assert.deepEqual(data.collection.outgoing(entry).map(l=>l.mode),['discrete','discrete'])
 const crossing=data.collection.outgoing(from)[0];assert.equal(crossing.mode,'continuous');assert.equal(crossing.to.scene,to)
 for(const id of campaignOrder(data)){const roundtrip=campaignWorld(data,id);assert.equal(roundtrip.campaign.collection.documents.filter(d=>d.world?.sharedWith).length,1);assert.deepEqual(campaignData(validate(JSON.parse(JSON.stringify(roundtrip)))).document,data.document)}
 const s=storage(),v=campaignVisit(data,{storage:s});v.step(near);v.choose('1');v.step(near);assert.equal(v.step(exit),from);v.enter(from)
 assert.deepEqual(v.items,['Chave']);const w=sceneDoc(data.document,from).world,{field}=makeWorld(w),c=w.bridgeCourse
 const geo=finishSteps(terrainSurfaceSteps({field,extent:field.step*field.resolution/2,maskAt:()=>{}})),geometry=crossingCollisionMesh(crossingGeometryPlan(field))
 const kcc=characterController(studioSpec,field,{extent:72,streamedTerrain:true,splitSupport:false}),stream=studioTransition(w,{segmentObject:()=>({}),segmentVisibility(){}})
 try{
  kcc.addTerrain('bed',geo.attributes.position.array,geo.index.array);kcc.addTerrain('river',geometry.vertices,geometry.indices)
  const body=spawnCharacter(studioSpec,w.playerSpawn),motion=studioMotion(movementProfile('explore'))
  await stream.start(body.z,body);let deck=false
  for(let tick=0;tick<1400&&v.id!==to;tick++){
   motion.step(body,1/60,{z:1},field,kcc,undefined,{time:tick/60,swell:1});stream.update(body.z,body);await Promise.resolve();stream.update(body.z,body)
   if(stream.region==='bridge-deck'&&body.grounded&&field.bridge(body.x,body.z))deck=true
   v.step(body,null,null,stream,field)
  }
  assert.ok(deck&&body.grounded&&c.sign*(body.z-c.center)>=8);assert.equal(v.id,to);assert.deepEqual(v.items,['Chave','Ponte'])
  const runtime={time:4,player:{x:body.x,y:body.y,z:body.z,yaw:body.yaw,pitch:0},objects:{},observers:{},patrol:{}}
  assert.equal(v.save(runtime),true)
  const stored=runStore(data,s,id=>sceneDoc(data.document,id).world).entry
  assert.equal(stored.status,'ok');assert.deepEqual(stored.value.path,[{scene:entry,choice:'first',link:first},{scene:from,choice:'single',link:crossing.id}]);assert.deepEqual(stored.value.inventory,['Chave','Ponte'])
  const restored=campaignVisit(data,{storage:s,restore:true});assert.equal(restored.id,to);assert.deepEqual(restored.resume,runtime);assert.deepEqual(restored.items,['Chave','Ponte'])
  restored.step({...body,x:0,z:sceneDoc(data.document,to).world.mission.z,grounded:true},null,null,stream,field)
  assert.equal(restored.done,true);assert.deepEqual(restored.items,['Chave','Ponte','Fim rio']);assert.equal(s.map.size,0)
 }finally{stream.dispose();kcc.dispose();geo.dispose()}
 const t=storage(),alternate=campaignVisit(data,{storage:t});alternate.step(near);alternate.choose('2');alternate.step(near);assert.equal(alternate.step(exit),other);alternate.enter(other);assert.deepEqual(alternate.items,['Folha']);alternate.step(exit);assert.ok(alternate.done);assert.deepEqual(alternate.items,['Folha','Fim campo'])
 assert.deepEqual(d,campaignWorld(data,entry))
})
test('no second physical route from one bridge source, no overlapping pair, no rewriting authored help',()=>{
 const {d,from,to}=project();edit(d,'open',{scene:from});d.entities.push(guide);edit(d,'mission',{chapter:'Vale',mission:{...mission,x:d.mission.x,z:d.mission.z}})
 const h=history(d,{load:validate,validate}),before=h.document
 assert.throws(()=>h.edit(w=>edit(w,'fork',{second:'Incompatível'})),/saída física única/);assert.deepEqual(h.document,before)
 edit(d,'open',{scene:to});const paired=structuredClone(d);assert.throws(()=>edit(d,'append',{chapter:'Terceira margem',location:'bridge'}),/Uma margem já pertence/);assert.deepEqual(d,paired)
 edit(d,'menu',{subtitle:'Ajuda',hud:'',still:false});const data=campaignData(d),start=sceneDoc(data.document,data.document.entry).world
 assert.match(start.sessionMenu.help.text,/1 ou 2 conforme as opções exibidas/)
 const root=campaignWorld(data,data.document.entry);root.sessionMenu.help.text='Texto autoral';edit(root,'menu',{subtitle:'Nova',hud:'',still:false});assert.equal(root.sessionMenu.help.text,'Texto autoral')
})
test('forking an earlier discrete link preserves already authored physical pair without mode conversion',()=>{
 const d=blank();d.entities.push(guide);edit(d,'start');edit(d,'mission',{mission});const entry=d.campaign.active
 edit(d,'append',{chapter:'Vale'});const from=d.campaign.active;landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6});edit(d,'mission',{chapter:'Vale',mission:reach(d.playerSpawn.z-20,'Ponte')})
 edit(d,'append',{chapter:'Outra margem',location:'bridge'});const to=d.campaign.active;edit(d,'mission',{chapter:'Outra margem',mission:reach(d.playerSpawn.z-10,'Fim rio')})
 edit(d,'open',{scene:entry});const before=structuredClone(d),linear=campaignData(d),discrete=linear.collection.successor(entry),continuous=linear.collection.successor(from)
 const h=history(d,{load:validate,validate});h.edit(w=>edit(w,'fork',{second:'Campo'}));const forked=h.document,mixed=campaignData(forked)
 assert.equal(mixed.document.topology,'graph');assert.equal(forked.mission.routes.first,discrete.id);assert.deepEqual(mixed.collection.transition(discrete.id),discrete);assert.deepEqual(mixed.collection.transition(continuous.id),continuous)
 assert.equal(continuous.to.scene,to);assert.equal(forked.campaign.collection.documents.filter(x=>x.world?.sharedWith).length,1)
 h.undo();assert.deepEqual(h.document,before);h.redo();assert.deepEqual(h.document,forked)
})
