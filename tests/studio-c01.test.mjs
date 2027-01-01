import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {spawnCharacter,landmarkCondition,angle,interactionSurface,interactionGeometry} from '@travessia/engine'
import {createStudioPlayerSceneBinding} from '../studio/player-scene-binding.js'
import {sceneInfo,sceneAction,approachWarnings} from '../studio/authoring/scene-actions.js'
import {studioOperationActions} from '../studio/operations-authoring.js'
import {importScore} from '../tools/adventure-profile.mjs'
import {landmarkProfile} from '../games/divina-comedia/src/landmark-profile.js'
import {composeAdventure} from '../studio/workspace/adventure-composition.js'
import {adventureCodec} from '../studio/workspace/adventure-document.js'

function scene(scale,kind='target',y=0){
 const doc={...blank(),entities:[{id:1,kind,x:-3,y,z:12,solid:true,yaw:35,scale}]}
 sceneAction(doc,{type:'interact',label:'Farol'},1)
 sceneAction(doc,{type:'marker',label:'Entrega',x:3,z:-6})
 return validate(doc)
}
function visit(doc,x,z,yaw,save){
 const terrain=makeWorld(doc),sim=simulate(doc,terrain),{field}=terrain
 const binding=createStudioPlayerSceneBinding({sim,field,document:doc})
 const p=spawnCharacter(studioSpec,{x,z});p.yaw=yaw
 const r=binding.attachInteractions(()=>p,{saved:save})
 const tick=press=>{binding.physics.step(p,1/60,{dx:0,dz:0});r.step(press)}
 try{
  for(let i=0;i<9;i++)tick(false)
  const before=r.status,heading=p.yaw
  for(let i=0;i<20;i++)tick(i===0)
  return {before,heading,yaw:p.yaw,after:r.status,save:r.checkpoint(),warnings:approachWarnings(doc,sim,field)}
 }finally{binding.releaseInteractions();binding.releasePhysics();sim.dispose()}
}
test('EXP-L08/L10 · ambos os contatos da auditoria, giro explícito e retomada sem dupla entrega',()=>{
 const doc=scene(1.5)
 for(const [x,z] of [[-3.6,11.05],[-1.88,11.87]]){
   const a=visit(doc,x,z,0)
   assert.equal(a.before.turn,true);assert.equal(a.heading,0);assert.notEqual(a.yaw,0)
   assert.equal(a.after.committed,1);assert.deepEqual(a.warnings,[])
   const b=visit(doc,x,z,a.yaw,JSON.parse(JSON.stringify(a.save)))
   assert.equal(b.after.committed,0);assert.deepEqual(b.after.operations.switches,[1])
   assert.equal(b.after.operations.state.objective.current,'objective-2')
 }
 assert.equal(visit(doc,-3,10,0).after.committed,0)
 assert.equal(visit(doc,-3,16,0).after.committed,0)
})
test('EXP-L09 · aproximação do KCC por oito direções, cilindros e caixas giradas, obstáculo alto',()=>{
 for(const kind of ['target','block'])for(const scale of [.75,1,1.5,3]){
   const doc=scene(scale,kind),target=doc.entities[0]
   for(let j=0;j<8;j++){
     const a=j*Math.PI/4,r=scale*.72+.64,x=-3+Math.cos(a)*r,z=12+Math.sin(a)*r
     assert.equal(visit(doc,x,z,angle({x,z},target)).after.committed,1)
   }
 }
 const high=scene(1.5,'target',5)
 const blocked=visit(high,-3,13.5,0)
 assert.equal(blocked.after.committed,0)
 assert.deepEqual(blocked.warnings,[{id:1,label:'Farol'}])
 const at={x:0,y:.9,z:4,yaw:0},surface=interactionSurface(at,{x:0,z:0,bottom:0,top:1,r:1.5})
 assert.equal(interactionGeometry(at,surface,studioOperationActions['checkpoint-switch']),null)
})
test('C01/F01/F04 · cada vínculo preserva as etapas, a condição e o nome da cena',()=>{
 const doc=scene(1.5)
 sceneAction(doc,{type:'start',title:'Passagem',chapter:'Antes',id:'exemplo-001'})
 sceneAction(doc,{type:'append',objective:'Ative e caminhe',z:-13,when:'operation',chapter:'Depois',location:''})
 assert.equal(sceneInfo(doc).name,'Depois')
 sceneAction(doc,{type:'open',scene:doc.campaign.collection.scenes[0].id})
 assert.equal(sceneInfo(doc).mission.when,'operation')
 assert.deepEqual(sceneInfo(validate(doc)).steps,['Farol','Entrega'])
})
test('T05 · nomes e condições saem do roteiro e dos recursos escolhidos, inclusive uma cena modificada',()=>{
 const t=importScore(),codec=adventureCodec(t)
 const blank=t.regions.map((_,i)=>({title:'Lugar '+i,mission:{title:'Objetivo '+i}}))
 const rows=t.regions.map((c,i)=>({action:'Acender',guide:c.guide,weather:'fog',exit:'Passar',seed:1000+i,
    ordered:true,pattern:i,encounter:i,sky:i,wave:i,choice:i,bridge:i-1,voices:i,star:i,music:0}))
 const d=composeAdventure(t,landmarkProfile,blank,{title:'Espelho',ending:'Fim.',subtitle:'Volta',rows})
 const rule=d.regions[0].requirements[0]
 assert.equal(d.regions[0].name,'Lugar 0')
 assert.equal(landmarkCondition(rule,'use',{},{}).accepted,true)
 Object.assign(rule,{kind:'mana',cost:25})
 const restored=codec.load(JSON.stringify(d)).regions[0].requirements[0]
 assert.equal(landmarkCondition(restored,'use',{mana:24},{}).accepted,false)
 assert.equal(landmarkCondition(restored,'use',{mana:25},{}).amount,25)
 assert.equal(landmarkProfile[0][0].kind,'use')
 rule.kind='script';assert.throws(()=>codec.validate(d))
 assert.throws(()=>composeAdventure(t,landmarkProfile,[],{title:'Sem cenas',rows}))
})

test('EXP-L05/L06 · pintar e reabrir solos vivos mantém a direção do vento e produz mapas próprios',async()=>{
 const {Scene}=await import('@travessia/engine/three')
 const {regionalOrigin,territory}=await import('@travessia/engine/living-environment')
 const {environmentDefaults,createOutdoorEnvironment,studioClimate}=await import('../studio/environment.js')
 const maps=new Set()
 const ecology=territory(42)
 for(const surface of ['forest','rocky','procedural']){
   const environment={...environmentDefaults,mode:'outdoor',weather:'rain',windBearing:90,surface}
   const d=validate(JSON.parse(JSON.stringify({...blank(),environment,ecology})))
   assert.equal(d.environment.surface,surface)
   const origin=regionalOrigin(d.ecology),clock=studioClimate(d,studioSpec,origin)
   const west=studioClimate({...d,environment:{...environment,windBearing:270}},studioSpec,origin)
   assert.ok(clock.state.windX>0&&west.state.windX<0)
   const outdoor=createOutdoorEnvironment(new Scene(),studioSpec,d,null,32)
   try{
     outdoor.update(0,clock.state,makeWorld(d).ecology)
     assert.ok(outdoor.procedural.wetness>0)
     maps.add(outdoor.material.map.image.data.slice(0,24).join(','))
   }finally{outdoor.dispose()}
 }
 assert.equal(maps.size,3)
})

test('C01 · o arquivo baixado do Studio abre no mesmo codec dos documentos da #508',async()=>{
 const {readFileSync}=await import('node:fs')
 const codec=adventureCodec(importScore())
 for(const name of ['Divina-C01','Divina-Comedia']){
   const file=readFileSync(new URL('../games/divina-comedia/projects/'+name+'.json',import.meta.url),'utf8')
   const d=codec.load(file)
   assert.equal(d.regions.length,8)
   assert.equal(d.connectionSpecs.length,7)
   if(name==='Divina-C01')assert.deepEqual(d,JSON.parse(file))
 }
})
