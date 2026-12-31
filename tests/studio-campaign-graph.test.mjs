import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,campaignWorld,checkCampaign,campaignRewardChapters,sceneDoc} from '../studio/campaign.js'
import {campaignOrder,graphCheckpoint} from '../studio/campaign-graph.js'
import {rewardSources} from '../studio/reward-links.js'
import {runStore} from '../studio/run-save.js'
const guide=()=>({id:1,kind:'actor',x:2,y:0,z:5,solid:true,scale:1,yaw:0,character:{role:'guide',life:80,strike:0,name:'Guia',line:'Siga o caminho.'}})
const m={title:'Escolha',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Chave',reply:{first:'Sol',second:'Lua',reward:'Folha'}}
const edit=(d,type,extra={})=>authorChapter(d,{type,title:'Jornada',chapter:'Bosque',id:'graph-123456',...extra})
const open=(d,scene)=>edit(d,'open',{scene})
const terminal=(d,item,title)=>{d.entities.push(guide());edit(d,'mission',{chapter:title,mission:{...m,reply:undefined,reward:'Fim '+title,echo:{item,line:'Recebeu '+item}}})}
const start=()=>{const d=blank();d.entities.push(guide());edit(d,'start');edit(d,'mission',{mission:m});return d}
function story(){
 const d=start(),entry=d.campaign.active
 edit(d,'fork',{first:'Jardim',second:'Rio'})
 const data=campaignData(d),[a,b,c]=campaignOrder(data)
 assert.equal(a,entry)
 for(const [id,item,title] of [[b,'Chave','Jardim'],[c,'Folha','Rio']]){
  open(d,id);d.entities.push(guide())
  edit(d,'mission',{chapter:title,mission:{title:'Concluir',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Fim '+title,echo:{item,line:'Recebeu '+item}}})
 }
 open(d,a)
 return {d,a,b,c}
}
const near={x:0,z:6,yaw:0,grounded:true},exit={...near,z:1}
function storage(){const map=new Map();return {map,getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
test('one authored fork undo/redo, actual routes and conditions, two endings, same offline document',()=>{
 const h=history(start(),{load:validate,validate}),before=h.document
 h.edit(d=>edit(d,'fork',{first:'Jardim',second:'Rio'}))
 const graph=h.document;assert.equal(campaignData(graph).collection.order,null)
 assert.equal(graph.campaign.collection.transitions.length,2)
 h.undo();assert.deepEqual(h.document,before);h.redo();assert.deepEqual(h.document,graph)
 const {d,a,b,c}=story(),data=campaignData(validate(JSON.parse(JSON.stringify(d))))
 checkCampaign(data)
 const projection=campaignRewardChapters(data)
 assert.deepEqual(rewardSources(projection,b).map(p=>p.item),['Chave'])
 assert.deepEqual(rewardSources(projection,c).map(p=>p.item),['Folha'])
 const source=sceneDoc(data.document,a).world.mission.routes
 const savedDoc=structuredClone(d)
 for(const [key,dest,item,title,link] of [['1',b,'Chave','Jardim',source.first],['2',c,'Folha','Rio',source.second]]){
  const s=storage(),run=campaignVisit(data,{storage:s})
  assert.equal(run.next,undefined);run.step(near);run.choose(key);run.step(near);assert.equal(run.next,dest)
  assert.equal(run.step({...exit,grounded:false}),undefined);assert.deepEqual(run.items,[])
  assert.equal(run.step(exit),dest)
  assert.throws(()=>run.enter(dest===b?c:b),/destino não liberado/)
  run.enter(dest);assert.deepEqual(run.items,[item])
  const store=runStore(data,s,id=>sceneDoc(data.document,id).world)
  assert.equal(store.entry.status,'ok');assert.equal(store.entry.version,3)
  const checkpoint=store.entry.value
  assert.deepEqual(checkpoint.path,[{scene:a,choice:key==='1'?'first':'second',link}])
  assert.equal(checkpoint.decision,null)
  assert.equal(store.write({...checkpoint,inventory:['Inventado']}),'invalid')
  assert.equal(store.write({...checkpoint,path:[{scene:a,choice:key==='1'?'first':'second',link:key==='1'?source.second:source.first}]}),'invalid')
  assert.equal(graphCheckpoint(data,id=>sceneDoc(data.document,id).world,{...checkpoint,scene:dest===b?c:b}),null)
  const resume=campaignVisit(data,{storage:s,restore:true});assert.equal(resume.id,dest)
  resume.step(near);assert.match(resume.message,new RegExp('Recebeu '+item))
  resume.choose('1');resume.step(near);resume.step(exit);assert.equal(resume.title,title);assert(resume.done);assert.deepEqual(resume.items,[item,'Fim '+title]);assert.equal(s.map.size,0)
 }
 assert.deepEqual(d,savedDoc)
 assert.equal(campaignData(campaignWorld(data,data.document.entry)).active,a)
})
test('graph routes reject cycles, invalid links and cross-path conditions without mutation',()=>{
 const {d,a,b,c}=story(),h=history(d,{load:validate,validate}),before=h.document
 h.edit(x=>open(x,b));const at=h.document
 assert.throws(()=>h.edit(x=>edit(x,'connect',{scene:a})),/ciclos/);assert.deepEqual(h.document,at)
 h.edit(x=>edit(x,'connect',{scene:c}))
 const joined=campaignData(h.document),p=campaignRewardChapters(joined)
 assert.deepEqual(rewardSources(p,c).map(r=>r.item).sort(),['Chave','Fim Jardim','Folha'])
 h.undo();assert.deepEqual(h.document,at)
 assert.throws(()=>h.edit(x=>edit(x,'mission',{mission:{...x.mission,echo:{item:'Folha',line:'Impossível'}}})),/Condição sem origem/)
 h.edit(x=>open(x,a));const entry=h.document
 assert.throws(()=>h.edit(x=>x.mission.routes.second=x.mission.routes.first),/destinos/)
 assert.deepEqual(h.document,entry)
 const malformed=structuredClone(before);malformed.campaign.collection.transitions[0].to.scene='ausente'
 assert.throws(()=>validate(malformed))
})
test('fork retains existing first destination only when conditions stay reachable; legacy remains byte exact',()=>{
 const d=start(),a=d.campaign.active
 edit(d,'append',{chapter:'Rio'});const b=d.campaign.active
 d.entities.push(guide());edit(d,'mission',{chapter:'Rio',mission:{title:'Ouvir',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Fim',echo:{item:'Folha',line:'Lua'}}})
 open(d,a);const h=history(d,{load:validate,validate}),before=h.document
 assert.throws(()=>h.edit(x=>edit(x,'fork',{second:'Jardim'})),/condição sem origem/)
 assert.deepEqual(h.document,before);assert.equal(campaignData(h.document).document.topology,'sequence')
 h.edit(x=>open(x,b));h.edit(x=>edit(x,'mission',{chapter:'Rio',mission:{...x.mission,echo:{item:'Chave',line:'Sol'}}}));h.edit(x=>open(x,a))
 const oldLink=campaignData(h.document).collection.successor(a).id
 h.edit(x=>edit(x,'fork',{second:'Jardim'}));assert.equal(h.document.mission.routes.first,oldLink)
 assert.equal(campaignData(h.document).collection.transition(oldLink).to.scene,b)
})
