import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate,actorSpec} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {editBeat} from '../studio/authoring/story-beats.js'
import {history} from '../studio/history.js'
import {campaignData,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {encounter} from '../studio/encounter.js'
import {observers} from '../studio/authoring/behavior.js'
import {compileLibrary} from '../studio/authoring/library.js'
import {playerActions} from '../studio/authoring/performance.js'
import {characterPreset,configureSpell} from '../studio/encounter-panel.js'
import hands from '../engine/examples/hand-sequence.json' with {type:'json'}
const edit=(doc,type,extra={})=>authorChapter(doc,{type,id:'branch-fight-13',title:'Escolhas',chapter:'Inicio',...extra})
const first={id:'beat-first',kind:'fight',title:'Lute cedo',actor:2,on:'first'}
const visit={id:'beat-visit',kind:'visit',title:'Passe pelo marco',x:0,z:5,radius:.75,on:'both'}
const second={id:'beat-second',kind:'fight',title:'Lute depois',actor:2,on:'second'}
const near={x:0,z:6,grounded:true},marker={...near,z:5},exit={...near,z:0}
function setup(){
 const d=blank()
 for(const [id,x,z,role] of [[1,2,5,'guide'],[2,0,3,'enemy']]){
  const actor={id,kind:'actor',x,z,y:0,scale:1,yaw:0,solid:true}
  d.entities.push(actor);characterPreset(d,actor,role,role==='guide'?{line:'Escolha.'}:{response:'push'})
 }
 configureSpell(d,{name:'Luz',cost:12,cooldown:.4,damage:36,range:7},hands)
 edit(d,'start');edit(d,'mission',{mission:{title:'Escolha',when:'talk',actor:1,x:0,z:0,radius:1,reward:'Moeda',reply:{first:'Lutar cedo',second:'Lutar tarde',reward:'Fita'}}})
 editBeat(d.mission,'save',first);editBeat(d.mission,'save',visit)
 const entry=d.campaign.active
 edit(d,'fork',{first:'A',second:'B'})
 const [,a,b]=d.campaign.collection.scenes
 for(const scene of [a.id,b.id]){
  edit(d,'open',{scene});edit(d,'mission',{chapter:scene,mission:{title:'Chegar',when:'reach',x:0,z:0,radius:1,reward:'Fim'}})
 }
 edit(d,'open',{scene:entry})
 return {d:validate(d),entry,a:a.id,b:b.id}
}
function authored(){
 const f=setup(),h=history(f.d,{load:validate,validate})
 const before=structuredClone(h.document);h.edit(w=>editBeat(w.mission,'save',second))
 const after=structuredClone(h.document);h.undo();assert.deepEqual(h.document,before);h.redo();assert.deepEqual(h.document,after)
 const reopened=validate(JSON.parse(JSON.stringify(after)));assert.deepEqual(reopened,after)
 return {...f,d:reopened}
}
test('authoring allows mutually exclusive fights only and leaves invalid history untouched',()=>{
 const {d}=authored(),h=history(d,{load:validate,validate}),before=structuredClone(h.document)
 for(const beat of [{...second,id:'beat-third'},{...second,id:'beat-third',on:'both'},{...first,id:'beat-conflict'}]){
  assert.throws(()=>h.edit(w=>editBeat(w.mission,'save',beat)),/adversário distinto/)
  assert.deepEqual(h.document,before);assert.equal(h.canUndo,false)
 }
 assert.throws(()=>h.edit(w=>{w.mission.opponent=2}),/adversário distinto/)
 assert.deepEqual(h.document,before)
})
function storage(){
 const mem=new Map()
 return {mem,getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)}
}
function host(world,trip,saved){
 const terrain=makeWorld(world),sim=simulate(world,terrain,null,saved),combat=encounter(world,saved?.combat)
 let time=saved?.time??0,contacts=[]
 const library=compileLibrary(world,actorSpec.actions),watch=observers(library,world,sim,terrain.field,actorSpec.actions,saved?.observers)
 const actions=playerActions(library.performance,{canFire:()=>true,fire(speed){
  const target=sim.interactionSocket(2)
  sim.fire({x:target.x,y:target.y,z:target.z+2.5},{x:0,y:0,z:-1},speed,0,(id,distance)=>{
   contacts.push([id,distance])
   if(!trip.dormant(id)&&combat.hit(id,distance)&&combat.defeated(id))sim.retireActor(id)
  })
  return sim.shots.at(-1)
 }},saved?.actions)
 function step(body){return trip.step(body,combat,null,null,terrain.field,id=>sim.interactionPosition(id))}
 function fire(){
  contacts=[];assert.equal(actions.start('cast'),true)
  for(let i=0;i<90;i++){actions.step();watch.step({...near,y:0});sim.step(1/60);time+=1/60}
  assert.ok(!actions.inspect().active)
  assert.equal(contacts.length,1);assert.equal(contacts[0][0],2)
 }
 return {combat,step,fire,checkpoint:()=>({player:{...near,y:0,yaw:0,pitch:0},time,combat:combat.checkpoint(),actions:actions.checkpoint(),objects:sim.saveObjects(),observers:watch.checkpoint(),patrol:{}}),close(){watch.dispose();actions.dispose();combat.dispose();sim.dispose()}}
}
test('both chosen branches use the same native actor once, reopen partial combat and award only their chosen route',()=>{
 const {d,entry,a,b}=authored(),data=campaignData(d),w=sceneDoc(data.document,entry).world
 for(const [choice,scene,reward,beat] of [['1',a,'Moeda',first],['2',b,'Fita',second]]){
  const mem=storage(),trip=campaignVisit(data,{storage:mem}),f=host(w,trip);let saved
  try{
   assert.equal(trip.dormant(2),true);f.fire();assert.equal(f.combat.health(2),90)
   f.step(near);trip.choose(choice);f.step(near)
   if(choice==='2'){
    assert.equal(trip.stage,visit.id);assert.equal(trip.dormant(2),true)
    f.fire();assert.equal(f.combat.health(2),90)
    f.step(marker)
   }
   assert.equal(trip.stage,beat.id);assert.equal(trip.dormant(2),false)
   f.fire();assert.equal(f.combat.health(2),54);f.step(near)
   assert.equal(trip.stage,beat.id)
   saved=f.checkpoint();assert.equal(trip.save(saved),true)
  }finally{f.close()}
  const resumed=campaignVisit(data,{storage:mem,restore:true}),g=host(w,resumed,resumed.resume)
  try{
   assert.equal(resumed.stage,beat.id);assert.equal(resumed.dormant(2),false)
   assert.deepEqual(resumed.resume,saved);assert.equal(g.combat.health(2),54)
   g.fire();assert.equal(g.combat.health(2),18);g.fire();assert.equal(g.combat.health(2),0)
   g.step(near);assert.equal(resumed.dormant(2),true)
   if(choice==='1'){assert.equal(resumed.stage,visit.id);g.step(marker)}
   assert.equal(resumed.stage,'exit');assert.deepEqual(resumed.items,[])
   assert.equal(g.step(exit),scene);assert.deepEqual(resumed.items,[reward])
   assert.equal(g.step(exit),undefined);assert.deepEqual(resumed.items,[reward])
   resumed.enter(scene);assert.deepEqual(resumed.items,[reward])
  }finally{g.close()}
 }
})
