import test from 'node:test'
import assert from 'node:assert/strict'
import {validate,blank} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,checkCampaign} from '../studio/campaign.js'
import {history} from '../studio/history.js'
const edit=(doc,type,chapter='Bosque')=>authorChapter(doc,{type,title:'Viagem',id:'demo-123456',chapter,
 mission:{title:'Chegar',when:'reach',x:0,z:1,radius:1,reward:'Luz',actor:0}})
test('capítulos compartilham histórico, progressão exige apoio e restaura em uma nova visita',()=>{
 const h=history(blank(),{load:validate,validate})
 for(const op of ['start','mission','append','mission'])h.edit(d=>edit(d,op,op==='append'?'Rio':'Bosque'))
 const data=campaignData(h.document)
 checkCampaign(data)
 const [a,b]=data.collection.order
 h.undo();assert.throws(()=>checkCampaign(campaignData(h.document)))
 h.redo()
 h.edit(d=>authorChapter(d,{type:'open',scene:a}))
 const saves=new Map(),storage={getItem:k=>saves.get(k),setItem:(k,v)=>saves.set(k,v),removeItem:k=>saves.delete(k)}
 const original=JSON.stringify(h.document)
 const c=campaignData(h.document)
 const v=campaignVisit(c,{storage})
 assert.equal(v.step({x:0,z:1,grounded:false}),undefined)
 assert.equal(v.step({x:0,z:1,grounded:true}),b)
 v.enter(b)
 const next=campaignVisit(c,{storage,restore:true})
 assert.equal(next.id,b);assert.deepEqual(next.items,['Luz'])
 next.step({x:0,z:1,grounded:true})
 assert.ok(next.done);assert.equal(saves.size,0)
 assert.equal(JSON.stringify(h.document),original)
 assert.throws(()=>h.edit(d=>d.campaign.collection.transitions[0].to.scene='missing'))
 assert.equal(JSON.stringify(h.document),original)
})

import {populateLocation,locationsList} from '../studio/authoring/locations.js'
test('cenas paramétricas podem ser reeditadas e publicadas com saída livre',()=>{
 for(const {key} of locationsList){
   const d=blank()
   populateLocation(d,key);edit(d,'start');edit(d,'mission')
   validate(d);checkCampaign(campaignData(d))
 }
})

test('adiar preserva a barreira, completar muda a saída e uma nova edição invalida o checkpoint',()=>{
 const d=blank(),actor={id:1,kind:'actor',x:2,y:0,z:5,solid:true,scale:1,yaw:0,
   character:{role:'guide',life:80,strike:0,name:'Guia',line:'Siga o caminho.'}}
 d.entities.push(actor)
 edit(d,'start')
 authorChapter(d,{type:'mission',title:'Viagem',chapter:'Bosque',mission:{title:'Falar',when:'talk',actor:1,x:0,z:0,radius:1,reward:'Sinal'}})
 edit(d,'append','Rio');edit(d,'mission','Rio')
 const [first,second]=campaignData(d).collection.order
 authorChapter(d,{type:'open',scene:first})
 const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
 const v=campaignVisit(campaignData(d),{storage})
 const near={x:0,z:6,yaw:0,grounded:true},exit={x:0,z:0,yaw:0,grounded:true}
 v.step(near);v.choose('2');v.step(near)
 assert.equal(v.step(exit),undefined)
 assert.deepEqual(v.items,[])
 v.step(near);v.choose('1');v.step(near)
 assert.equal(v.step(exit),second)
 v.enter(second)
 assert.deepEqual(v.items,['Sinal'])
 assert.equal(campaignVisit(campaignData(d),{storage,restore:true}).id,second)
 d.mission.reward='Outra'
 assert.equal(campaignVisit(campaignData(d),{storage,restore:true}).id,first)
 d.entities=[]
 assert.throws(()=>validate(d),/personagem/)
})

test('acabamento em lote compartilha histórico e mantém nomes reservados e superfícies pintadas',()=>{
 const doc=blank()
 populateLocation(doc,'garden')
 edit(doc,'start');edit(doc,'mission')
 const h=history(doc,{load:validate,validate})
 const style=d=>authorChapter(d,{type:'style',finish:'local',light:true})
 h.edit(style)
 const after=h.document
 assert.equal(after.localLights.lights.length,1)
 assert.equal(after.building.materials.stone,'weathered-rock')
 h.undo();assert.deepEqual(h.document,doc)
 h.redo();assert.deepEqual(h.document,after)
 h.edit(d=>authorChapter(d,{type:'style',finish:'porcelain',light:true}))
 assert.deepEqual(h.document.building.materials,after.building.materials)
 assert.equal(h.document.localLights.lights.length,1)
 checkCampaign(campaignData(h.document))
})

test('respostas distintas convergem, a memória do inventário atravessa o checkpoint',()=>{
 const d=blank()
 const guide=()=>({id:1,kind:'actor',x:2,y:0,z:5,solid:true,scale:1,yaw:0,
   character:{role:'guide',life:80,strike:0,name:'Guia',line:'Siga o caminho.'}})
 d.entities.push(guide())
 edit(d,'start')
 const mission={title:'Escolha',when:'talk',actor:1,x:0,z:0,radius:1,reward:'Luz'}
 const reply={first:'O sol',second:'A lua',reward:'Prata'}
 authorChapter(d,{type:'mission',title:'Viagem',chapter:'Bosque',mission:{...mission,reply}})
 edit(d,'append','Rio')
 d.entities.push(guide())
 authorChapter(d,{type:'mission',title:'Viagem',chapter:'Rio',mission:{...mission,echo:{item:'Prata',line:'Vejo a lua.'}}})
 const [first,second]=campaignData(d).collection.order
 authorChapter(d,{type:'open',scene:first})
 validate(d)
 const data=campaignData(d),initial=structuredClone(d)
 const near={x:0,z:6,yaw:0,grounded:true},exit={...near,z:0}
 for(const [key,reward] of [['1','Luz'],['2','Prata']]){
   const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
   const run=campaignVisit(data,{storage})
   run.step(near)
   assert.match(run.message,/A lua/)
   run.choose(key);run.step(near)
   assert.equal(run.step(exit),second)
   run.enter(second)
   const resumed=campaignVisit(data,{storage,restore:true})
   assert.equal(resumed.id,second)
   assert.deepEqual(resumed.items,[reward])
   resumed.step(near)
   assert.match(resumed.message,key==='1'?/Siga o caminho/:/Vejo a lua/)
 }
 assert.deepEqual(d,initial)
 d.mission.reply.second=reply.first
 assert.throws(()=>validate(d),/respostas/)
})

import {rewardSources,rewardRenamePlan} from '../studio/reward-links.js'
test('renomear recompensa referenciada atualiza a condição em uma edição histórica sem inventar inventário',()=>{
 const d=blank(),guide=()=>({id:1,kind:'actor',x:2,y:0,z:5,solid:true,scale:1,yaw:0,character:{role:'guide',life:80,strike:0,name:'Guia',line:'Siga o caminho.'}})
 d.entities.push(guide());edit(d,'start')
 const mission={title:'Escolha',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Chave'}
 const reply={first:'O sol',second:'A lua',reward:'Prata'}
 authorChapter(d,{type:'mission',title:'Viagem',chapter:'Bosque',mission:{...mission,reply}})
 edit(d,'append','Rio');d.entities.push(guide())
 authorChapter(d,{type:'mission',title:'Viagem',chapter:'Rio',mission:{...mission,echo:{item:'Prata',line:'Vejo a lua.'}}})
 const [a,b]=campaignData(d).collection.order
 authorChapter(d,{type:'open',scene:a})
 const h=history(d,{load:validate,validate}),initial=structuredClone(h.document)
 const editReward=reward=>h.edit(world=>authorChapter(world,{type:'mission',title:'Viagem',chapter:'Bosque',mission:{...mission,reply:{...reply,reward}}}))
 const condition=world=>campaignData(world).document.documents.find(s=>s.id===campaignData(world).document.scenes.find(s=>s.id===b).document).world.mission.echo.item
 editReward('Folha');const renamed=structuredClone(h.document)
 assert.equal(condition(renamed),'Folha')
 h.undo();assert.deepEqual(h.document,initial);h.redo();assert.deepEqual(h.document,renamed)
 assert.throws(()=>editReward(''),/usada pela condição/);assert.deepEqual(h.document,renamed)
 const data=campaignData(validate(JSON.parse(JSON.stringify(renamed))))
 for(const choice of ['1','2']){
  const run=campaignVisit(data),near={x:0,z:6,yaw:0,grounded:true},exit={...near,z:1}
  run.step(near);run.choose(choice);run.step(near);assert.equal(run.step(exit),b);run.enter(b);run.step(near)
  assert.deepEqual(run.items,[choice==='1'?'Chave':'Folha'])
  assert.match(run.message,choice==='1'?/Siga o caminho/:/Vejo a lua/)
 }
 assert.deepEqual(h.document,renamed)
 const orphan=structuredClone(renamed)
 const stored=orphan.campaign.collection
 stored.documents.find(x=>x.id===stored.scenes.find(x=>x.id===b).document).world.mission.echo.item='Antigo'
 assert.doesNotThrow(()=>validate(orphan))
 assert.throws(()=>checkCampaign(campaignData(orphan)),/Rio · Condição sem origem anterior: Antigo/)
})
test('relações de nome preservam fontes compartilhadas, rejeitam fusão implícita e não reescrevem órfãos antigos',()=>{
 const mission=(reward,extra={})=>({reward,...extra}),a={id:'a',title:'Bosque',mission:mission('Luz')},b={id:'b',title:'Rio',mission:mission('Folha')},c={id:'c',title:'Jardim',mission:mission('',{echo:{item:'Luz'}})}
 assert.deepEqual(rewardSources([a,b,c],'c','Luz').map(p=>[p.id,p.choice]),[['a','reward']])
 assert.deepEqual(rewardRenamePlan([a,b,c],'a',mission('Sol')),[{id:'c',item:'Sol'}])
 assert.throws(()=>rewardRenamePlan([a,b,c],'a',mission('Folha')),/usada pela condição/)
 assert.deepEqual(rewardRenamePlan([a,{...b,mission:mission('Luz')},c],'a',mission('Sol')),[])
 const two={...a,mission:mission('Folha',{reply:{reward:'Luz'}})}
 assert.throws(()=>rewardRenamePlan([two,c],'a',mission('Folha',{reply:{reward:'Folha'}})),/usada pela condição/)
 assert.deepEqual(rewardRenamePlan([a,b,{...c,mission:mission('',{echo:{item:'Ausente'}})}],'a',mission('Sol')),[])
 assert.throws(()=>rewardRenamePlan([a,b,c],'b',mission('Folha',{echo:{item:'Ausente'}})),/Condição sem origem/)
})
