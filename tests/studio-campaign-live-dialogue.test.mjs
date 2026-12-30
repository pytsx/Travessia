import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit} from '../studio/campaign.js'
import {createStudioPlayerSceneBinding} from '../studio/player-scene-binding.js'
import {createNpcPatrolSession} from '../studio/authoring/moving-npc.js'

test('campaign talk follows resident native patrol, not authored spawn; direction and choice share live pose',async()=>{
 const doc=blank()
 doc.entities=[{id:1,kind:'actor',x:-8,z:0,y:0,yaw:90,scale:1,solid:true,character:{role:'guide',life:80,strike:0,name:'Guia',line:'Siga o caminho.'}}]
 doc.npcPatrols={version:1,actors:[{actorId:1,points:[{x:-8,z:0},{x:8,z:0}],speed:1.7,range:1,halfAngle:.2,memory:.4}]}
 authorChapter(doc,{type:'start',title:'Viagem',id:'demo-123456',chapter:'Bosque'})
 authorChapter(doc,{type:'mission',title:'Viagem',chapter:'Bosque',mission:{title:'Falar',when:'talk',actor:1,x:0,z:10,radius:1,reward:'Sinal'}})
 validate(doc)
 const original=JSON.stringify(doc),data=campaignData(doc),terrain=makeWorld(doc),sim=simulate(doc,terrain)
 const binding=createStudioPlayerSceneBinding({sim,field:terrain.field,document:doc}),physics=binding.physics
 physics.sync(sim.colliders())
 const session=await createNpcPatrolSession(doc,{sim,field:terrain.field,physics})
 try{
  const distant={x:15,z:15,y:0,r:.36}
  for(let i=0;i<480;i++){session.step(distant);sim.step(1/60)}
  const at=sim.interactionPosition(1)
  assert.ok(at.x>5&&at.x<7)
  const visit=campaignVisit(data),nearOld={x:-8,z:1,y:0,yaw:0,grounded:true},nearLive={x:at.x,z:at.z+1,y:0,yaw:0,grounded:true}
  const step=(v,p,provider=sim.interactionPosition)=>v.step(p,null,null,null,terrain.field,provider)
  step(visit,nearOld)
  assert.match(visit.message,/Aproxime-se de Guia →/)
  assert.doesNotMatch(visit.message,/Aceitar/)
  visit.choose('1');step(visit,nearOld)
  assert.equal(visit.stage,'event')
  // A providerless caller cannot accidentally accept a moving actor's spawn.
  const absent=campaignVisit(data)
  absent.step(nearOld);absent.choose('1');absent.step(nearOld)
  assert.equal(absent.stage,'event')
  assert.match(absent.message,/Guia indisponível/)
  step(visit,nearLive)
  assert.match(visit.message,/Aceitar/)
  visit.choose('2');step(visit,nearLive)
  assert.match(visit.message,/Conversa adiada/)
  assert.equal(visit.stage,'event')
  visit.choose('1');step(visit,nearLive,()=>null)
  assert.match(visit.message,/Guia indisponível/)
  assert.doesNotMatch(visit.message,/Aceitar|Conversa adiada/)
  assert.equal(visit.stage,'event')
  step(visit,nearLive)
  assert.match(visit.message,/Aceitar/)
  assert.equal(visit.stage,'event','must choose again after unavailability')
  visit.choose('1');step(visit,nearOld)
  assert.equal(visit.stage,'event','must still be near at commit time')
  step(visit,nearLive);visit.choose('1');step(visit,nearLive)
  assert.equal(visit.stage,'exit')
  assert.deepEqual(visit.items,[])
  assert.equal(JSON.stringify(doc),original)
 }finally{session.dispose();binding.releasePhysics();sim.dispose()}
})
