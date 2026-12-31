import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {editBeat} from '../studio/authoring/story-beats.js'
import {approaches} from '../studio/authoring/rehearsal.js'
import {validateBeats,chapterRun} from '../studio/story-beats.js'
import {campaignData,campaignVisit,sceneDoc,campaignRewardChapters} from '../studio/campaign.js'
import {events} from '../studio/workspace/story-map.js'
import {runStore} from '../studio/run-save.js'
const speaker={id:1,x:2,y:0,z:6,scale:1,kind:'actor',solid:true,yaw:0,character:{role:'guide',life:90,strike:2,name:'Nara',line:'Escolha o barco.'}}
const say={id:'beat-1',title:'Ouça',kind:'say',on:'second',actor:1,line:'Leve esta fita.'}
const point={id:'beat-2',title:'Pedra',kind:'visit',on:'both',x:0,z:3,radius:1}
const mission={title:'Siga',when:'talk',actor:1,x:0,z:0,radius:1,reward:'Moeda',reply:{first:'Lutar',second:'Ouvir',reward:'Fita'},beats:[say,point]}
const finish={title:'Chegada',when:'reach',x:0,z:-4,radius:1,reward:'Mar',ending:'Barca livre.'}
const edit=(doc,type,options)=>authorChapter(doc,{type,id:'story-82779',title:'O rio',chapter:'Partida',...options})
function setup(){
 const d=blank()
 d.entities.push(structuredClone(speaker))
 edit(d,'start');edit(d,'mission',{mission})
 const entry=d.campaign.active
 edit(d,'fork',{first:'A',second:'B',firstLocation:'stone',secondLocation:'court'})
 const [,a,b]=d.campaign.collection.scenes
 for(const [scene,chapter] of [[a.id,'A'],[b.id,'B']]){
   edit(d,'open',{scene});edit(d,'mission',{chapter,mission:finish})
 }
 edit(d,'open',{scene:entry})
 return {d,entry,a:a.id,b:b.id}
}
const near={x:0,z:6,grounded:true},exit={...near,z:0}
test('sequência por resposta respeita fala, posição real, pé no solo e prêmio único',()=>{
 const {d,a,b}=setup()
 for(const [key,scene,item] of [['1',a,'Moeda'],['2',b,'Fita']]){
   const trip=campaignVisit(campaignData(validate(d)))
   trip.step(near);trip.choose(key);trip.step(near)
   if(key==='2'){
     assert.equal(trip.stage,say.id)
     trip.step(near,null,null,null,null,()=>null)
     assert.doesNotMatch(trip.message,/Leve esta fita/)
     trip.step(near);assert.match(trip.message,/Leve esta fita/)
     trip.choose('1');trip.step(near)
   }
   assert.equal(trip.stage,point.id)
   trip.step(exit);assert.deepEqual(trip.items,[])
   trip.step({...near,z:3,grounded:false});assert.equal(trip.stage,point.id)
   trip.step({...near,z:3});assert.equal(trip.stage,'exit')
   assert.equal(trip.step(exit),scene);trip.enter(scene)
   assert.deepEqual(trip.items,[item])
   trip.step({...exit,z:-4});assert.ok(trip.done);assert.match(trip.message,/Barca livre/)
   assert.deepEqual(trip.items,[item,'Mar'])
 }
})
test('retoma dentro da fala exclusiva e recusa salto de etapa no checkpoint',()=>{
 const {d}=setup(),data=campaignData(d),mem=new Map()
 const storage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)}
 const trip=campaignVisit(data,{storage})
 trip.step(near);trip.choose('2');trip.step(near)
 const frame={player:{...near,y:0,pitch:0,yaw:0},time:0,combat:{serial:0,cooldowns:[],authority:{version:1,entities:[{id:'player'},{id:'actor-1'}]}},observers:{},patrol:{},objects:{}}
 assert.ok(trip.save(frame))
 const store=runStore(data,storage,id=>sceneDoc(data.document,id).world)
 const saved=store.entry.value
 assert.equal(saved.decision,'second')
 assert.equal(store.write({...saved,objective:{...saved.objective,current:'exit'}}),'invalid')
 assert.equal(store.write({...saved,decision:'first',alternates:[]}),'invalid')
 const resumed=campaignVisit(data,{storage,restore:true})
 assert.equal(resumed.stage,'beat-1');resumed.step(near);assert.match(resumed.message,/Leve esta fita/)
})
test('ensaio distingue rotas convergentes e não altera o documento nem aceita armazenamento',()=>{
 const {d,entry,a,b}=setup()
 edit(d,'open',{scene:a})
 edit(d,'append',{chapter:'Foz'});edit(d,'mission',{mission:finish,chapter:'Foz'})
 const target=d.campaign.active
 edit(d,'open',{scene:b});edit(d,'connect',{scene:target})
 const data=campaignData(d),before=structuredClone(d),chapters=campaignRewardChapters(data)
 const paths=approaches(chapters,target)
 assert.deepEqual(paths.map(p=>p.items),[['Moeda','Mar'],['Fita','Mar']])
 assert.deepEqual(paths[1].path.map(p=>p.id),[entry,b])
 const preview={scene:target,items:paths[1].items}
 const visit=campaignVisit(data,{preview});assert.equal(visit.id,target)
 assert.deepEqual(visit.items,preview.items);assert.equal(visit.save(null),false)
 assert.throws(()=>campaignVisit(data,{storage:{getItem(){return null}},preview}),/ensaio separado/)
 assert.deepEqual(d,before)
 const {nodes,edges}=events(chapters.map(c=>({...c,cues:[]})))
 const special=nodes.find(n=>n.beat?.id===say.id)
 assert.equal(edges.find(([,to])=>to===special)[0].text,'Ouvir')
 assert.equal(nodes.filter(n=>n.beat?.id===point.id).length,2)
})
test('ordem, identidade, histórico e referência ao ator são preservados',()=>{
 const {d}=setup(),h=history(d,{load:validate,validate})
 h.edit(x=>editBeat(x.mission,'up',point));assert.equal(h.document.mission.beats[0].id,point.id)
 h.undo();assert.deepEqual(h.document,d);h.redo()
 h.edit(x=>edit(x,'mission',{mission:{...mission,beats:undefined,title:'Vá'}}))
 assert.equal(h.document.mission.beats[0].id,point.id)
 const before=structuredClone(h.document)
 for(const bad of [ [say,say],[{...point,z:99}],[{...say,actor:7}],[{...say,on:'else'}],[{...say,line:''}],[{...say,kind:'fight'}] ]){
   assert.throws(()=>h.edit(x=>{x.mission.beats=bad}))
   assert.deepEqual(h.document,before)
 }
 assert.throws(()=>h.edit(x=>{delete x.mission.reply}))
})
test('encontro opcional permanece inativo antes da ordem e quando poupado',()=>{
 const {d}=setup(),data=campaignData(d),scene=sceneDoc(data.document,data.active).world
 scene.entities.push({...speaker,id:2,character:{...speaker.character,role:'enemy',name:'Vigia'}})
 scene.spell={name:'Fagulha'}
 scene.mission.beats.push({id:'beat-3',kind:'fight',title:'Vença',actor:2,on:'first'})
 validateBeats(scene,30)
 const v=campaignVisit(data)
 assert.ok(v.dormant(2));v.step(near);v.choose('1');v.step(near)
 assert.ok(v.dormant(2));v.step({...near,z:3});assert.equal(v.dormant(2),false)
 v.step(near,{health:()=>1});assert.equal(v.stage,'beat-3')
 v.step(near,{health:()=>0});assert.equal(v.stage,'exit')
 assert.equal(v.dormant(2),true)
 const snapshot=chapterRun(scene.mission,'a',true).snapshot()
 assert.throws(()=>chapterRun(scene.mission,'a',true,{...snapshot,current:'beat-3'}))
})
test('uma etapa de localização concluída conserva a orientação para a saída nos passos seguintes',()=>{
 const {d,a}=setup()
 edit(d,'open',{scene:a})
 edit(d,'mission',{mission:{...finish,beats:[point]},chapter:'A'})
 const v=campaignVisit(campaignData(validate(d)))
 v.step(near);assert.match(v.message,/Pedra/)
 v.step({...near,z:3});assert.equal(v.stage,'exit')
 v.step(near);assert.match(v.message,/Alcance a saída/)
})
