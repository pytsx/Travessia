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
