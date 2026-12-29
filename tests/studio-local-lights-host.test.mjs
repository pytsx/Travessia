import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {compileStudioLocalLights} from '../studio/local-light-authoring.js'
const crate={id:1,kind:'block',x:0,y:0,z:0,yaw:0,scale:1,solid:true,dynamic:true}
const lantern={id:2,kind:'block',x:-3,y:0,z:2,yaw:0,scale:1,solid:false}
const recipe={version:1,lights:[{id:'lamp',kind:'point',color:0xffad52,intensity:8,range:4,position:{x:0,y:1,z:0},anchor:'2'}]}
const source={...blank(),entities:[crate,lantern]}
function replay(doc){const s=simulate(validate(doc),makeWorld(doc));try{s.impulse(1,3,0);const frames=[];for(let i=0;i<90;i++){s.step(1/60);frames.push(s.positions())}return frames}finally{s.dispose()}}
test('real Studio host validates authored light, legacy absence and native physics remain exact',()=>{
 const light={...source,localLights:recipe};assert.deepEqual(validate(light),light);assert.deepEqual(replay(light),replay(source));assert.equal(compileStudioLocalLights(source,32,makeWorld(source).field),undefined);assert.deepEqual(compileStudioLocalLights(light,32,makeWorld(light).field),recipe)
 const serialized=JSON.parse(JSON.stringify(light));assert.deepEqual(validate(serialized),light)
})
test('actual Studio history rejects removing a referenced static visual or enabling unsupported motion without mutating document/future',()=>{
 const d={...source,localLights:recipe},h=history(d,{load:validate,validate});h.edit(next=>{next.localLights.lights[0].intensity=12});h.undo();assert.equal(h.canRedo,true)
 assert.throws(()=>h.edit(next=>{next.entities=next.entities.filter(e=>e.id!==2)}));assert.throws(()=>h.edit(next=>{next.entities[1].dynamic=true}));assert.deepEqual(h.document,d);assert.equal(h.canRedo,true);h.redo();assert.equal(h.document.localLights.lights[0].intensity,12)
 h.edit(next=>{delete next.localLights;next.entities=next.entities.filter(e=>e.id!==2)});assert.equal(h.document.localLights,undefined);assert.equal(h.document.entities.length,1)
})

test('legacy world replacement clears free and anchored lights and undo restores the exact previous document',()=>{
 const legacy={...blank(),entities:[crate]};assert.deepEqual(validate(legacy),legacy)
 for(const light of [recipe.lights[0],{...recipe.lights[0],anchor:undefined}]){
  const item=structuredClone(light);if(item.anchor===undefined)delete item.anchor
  const lit={...source,localLights:{version:1,lights:[item]}}
  const h=history(lit,{load:validate,validate})
  // Mirrors the optional-field cleanup in the native import transaction;
  // the production browser test separately drives the actual load handler.
  h.edit(draft=>{delete draft.localLights;Object.assign(draft,legacy)})
  assert.deepEqual(h.document,legacy);assert.equal(compileStudioLocalLights(h.document,32,makeWorld(h.document).field),undefined)
  h.undo();assert.deepEqual(h.document,lit);h.redo();assert.deepEqual(h.document,legacy)
 }
})
