import test from 'node:test'
import assert from 'node:assert/strict'
import {history} from '../studio/history.js'
import {blank,validate} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,sceneDoc} from '../studio/campaign.js'
const codec={load:validate,validate}
const block=(x=1)=>({id:1,kind:'block',x,y:0,z:1,scale:1,yaw:0,solid:true})
function imported(){
 const d=blank();d.entities.push(block())
 const edit=type=>authorChapter(d,{type,id:'history-owner',title:'Jornada',chapter:'Primeira',mission:{when:'reach',title:'Saída',x:0,z:-3,radius:1,reward:'Luz'}})
 edit('start');edit('mission');return d
}
test('original author document mutation cannot rewrite undo/redo snapshots',()=>{
 const initial=blank(),original=structuredClone(initial),h=history(initial,codec)
 h.edit(d=>{d.seed+=10});const committed=h.document
 initial.seed+=20
 h.undo();assert.deepEqual(h.document,original)
 h.redo();assert.deepEqual(h.document,committed)
 initial.entities.push(block())
 assert.deepEqual(h.document,committed)
})
test('native Studio campaign import copies nested author data and round trips after caller edits',()=>{
 const source=imported(),h=history(blank(),codec)
 // Same assignment used by loadWorld in studio/lab.js.
 h.edit(draft=>Object.assign(draft,source))
 const committed=h.document,encoded=JSON.stringify(committed)
 source.entities[0].x=4
 source.seed+=1
 assert.equal(JSON.stringify(h.document),encoded)
 assert.equal(JSON.stringify(validate(JSON.parse(encoded))),encoded)
 const data=campaignData(h.document)
 assert.deepEqual(sceneDoc(data.document,data.active).world.entities,committed.entities)
 h.undo();assert.equal(h.document.campaign,undefined)
 h.redo();assert.equal(JSON.stringify(h.document),encoded)
 assert.equal(source.entities[0].x,4)
})
test('retained edit draft cannot mutate committed revision or future branch',()=>{
 const h=history(blank(),codec);let escaped
 h.edit(d=>{escaped=d;d.seed=2;d.entities.push(block())})
 const committed=h.document
 escaped.seed=3;escaped.entities[0].x=5
 assert.deepEqual(h.document,committed)
 h.undo()
 const prior=h.document
 assert.throws(()=>h.edit(d=>{d.seed=-1}))
 assert.deepEqual(h.document,prior);assert.equal(h.canRedo,true)
 h.redo();assert.deepEqual(h.document,committed)
 h.undo();h.edit(d=>{d.seed=8})
 assert.equal(h.canRedo,false);assert.equal(h.document.seed,8)
})
test('codec normalization handles independent data without mutating caller or retained codec source',()=>{
 const initial={nested:{seed:1},array:new Uint8Array([1,2])},shared={nested:{seed:7},array:new Uint8Array([5,6])}
 let checks=0
 const h=history(initial,{
   load(v){v.nested.seed=3;return shared},
   validate(v){checks++;v.nested.seed=Math.max(0,v.nested.seed)},
 })
 assert.equal(initial.nested.seed,1);shared.nested.seed=20;shared.array[0]=9
 assert.deepEqual(h.document,{nested:{seed:7},array:new Uint8Array([5,6])})
 const external={seed:-2};h.edit(d=>{d.nested=external})
 assert.equal(checks,1);assert.equal(external.seed,-2);assert.equal(h.document.nested.seed,0)
 external.seed=100;assert.equal(h.document.nested.seed,0)
 h.undo();assert.equal(h.document.nested.seed,7)
})
