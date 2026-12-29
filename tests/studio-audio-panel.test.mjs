import test from 'node:test'
import assert from 'node:assert/strict'
import {editStudioAudio,validateStudioAudioBindings} from '../studio/audio-panel.js'
const ports={targets:[{id:'box-1',label:'Caixa',triggers:['push','contact']},{id:'floor',triggers:['contact']}]}
function apply(data,op,context=ports){return editStudioAudio(data,op,context).recipe}
test('author local cue, spatial emitter, exact target and JSON without code',()=>{
  let r=apply(undefined,{type:'add-cue'})
  r=apply(r,{type:'cue',id:'som-1',field:'asset',value:'bell'})
  r=apply(r,{type:'cue',id:'som-1',field:'gain',value:.8})
  r=apply(r,{type:'add-emitter',cue:'som-1',position:{x:120,y:2,z:-120}})
  r=apply(r,{type:'emitter',id:'emissor-1',field:'trigger',value:'contact'})
  r=apply(r,{type:'emitter',id:'emissor-1',field:'target',value:'floor'})
  assert.deepEqual(r.emitters[0],{id:'emissor-1',cue:'som-1',trigger:'contact',target:'floor',position:{x:120,y:2,z:-120}})
  assert.deepEqual(validateStudioAudioBindings(JSON.parse(JSON.stringify(r)),ports),r)
  assert.throws(()=>apply(r,{type:'remove-cue',id:'som-1'}),/vinculados/)
  assert.throws(()=>apply(r,{type:'emitter',id:'emissor-1',field:'target',value:'unknown'}),/alvo/)
  assert.throws(()=>validateStudioAudioBindings(r,{staticOnly:true}),/estática/)
  assert.throws(()=>apply(r,{type:'cue',id:'som-1',field:'asset',value:'http://sound'}),/Studio audio/)
  assert.equal(r.cues[0].asset,'bell')
  r=apply(r,{type:'remove-emitter',id:'emissor-1'})
  r=apply(r,{type:'remove-cue',id:'som-1'})
  assert.deepEqual(r,{version:1,cues:[],emitters:[]})
})
test('static 256m scene supports manual and zones but never physical events',()=>{
  const p={staticOnly:true,targets:[]}
  let r=apply(undefined,{type:'add-cue',loop:true},p)
  r=apply(r,{type:'add-emitter',cue:'som-1',position:{x:125,y:1,z:124}},p)
  r=apply(r,{type:'emitter',id:'emissor-1',field:'radius',value:12},p)
  r=apply(r,{type:'add-cue'},p)
  r=apply(r,{type:'add-emitter',cue:'som-2',position:{x:-125,y:1,z:124}},p)
  assert.equal(r.emitters[0].trigger,'zone');assert.equal(r.emitters[0].radius,12)
  assert.equal(r.emitters[1].trigger,'manual')
  assert.throws(()=>apply(r,{type:'emitter',id:'emissor-2',field:'trigger',value:'push'},p),/Nenhum alvo/)
  assert.throws(()=>apply(r,{type:'cue',id:'som-1',field:'anchor',value:'listener'},p),/Studio audio/)
  assert.deepEqual(validateStudioAudioBindings(JSON.parse(JSON.stringify(r)),p),r)
})
test('slice validation and source change trim only through explicit edit; no mutation of old data',()=>{
  let r=apply(undefined,{type:'add-cue'})
  r=apply(r,{type:'cue',id:'som-1',field:'offset',value:1.5})
  assert.throws(()=>apply(r,{type:'cue',id:'som-1',field:'duration',value:2}),/excede/)
  const next=apply(r,{type:'cue',id:'som-1',field:'asset',value:'bell'})
  assert.equal(r.cues[0].offset,1.5)
  assert.equal(next.cues[0].asset,'bell')
  assert.ok(next.cues[0].offset+next.cues[0].duration<=1.5+1e-6)
  assert.throws(()=>apply(r,{type:'cue',id:'som-1',field:'gain',value:NaN}),/Studio audio/)
})

import {studioAudioBindings} from '../studio/audio-panel.js'
import {editStudioOperations} from '../studio/operations-authoring.js'
test('bind nonloop cue to stable operation target in static scene, reject removed/invalid binding atomically',()=>{
  const block={id:1,kind:'block',x:0,y:0,z:5.4,yaw:0,scale:1,solid:true}
  const plain={version:1,world:'travessia-studio',worldSize:256,relief:'flat',seed:42,amplitude:3,entities:[block]}
  const operations=editStudioOperations(plain,{type:'add',step:{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Confirmar marco'}}).recipe
  const doc={...plain,operations}
  const bindings=studioAudioBindings(doc)
  assert.equal(bindings.staticOnly,true)
  assert.deepEqual(bindings.targets,[{id:'target-1',label:'Confirmar marco · checkpoint-switch',triggers:['operation']}])
  let audio=apply(undefined,{type:'add-cue'},bindings)
  audio=apply(audio,{type:'cue',id:'som-1',field:'asset',value:'bell'},bindings)
  audio=apply(audio,{type:'add-emitter',cue:'som-1',position:{x:7,y:0,z:7}},bindings)
  audio=apply(audio,{type:'emitter',id:'emissor-1',field:'trigger',value:'operation'},bindings)
  const before=JSON.stringify(audio)
  assert.equal(audio.emitters[0].target,'target-1')
  assert.deepEqual(validateStudioAudioBindings(JSON.parse(before),studioAudioBindings(JSON.parse(JSON.stringify(doc)))),audio)
  assert.throws(()=>validateStudioAudioBindings(audio,studioAudioBindings(plain)),/alvo/)
  assert.throws(()=>apply(audio,{type:'emitter',id:'emissor-1',field:'target',value:'1'},bindings),/Studio audio/)
  assert.throws(()=>apply(audio,{type:'emitter',id:'emissor-1',field:'target',value:'unknown'},bindings),/alvo/)
  assert.throws(()=>apply(audio,{type:'emitter',id:'emissor-1',field:'trigger',value:'push'},bindings),/Nenhum alvo/)
  assert.equal(JSON.stringify(audio),before)
  // Existing manual/zone legacy remains exactly valid without operations.
  const manual=apply(audio,{type:'emitter',id:'emissor-1',field:'trigger',value:'manual'},bindings)
  assert.equal(Object.hasOwn(manual.emitters[0],'target'),false)
  assert.deepEqual(validateStudioAudioBindings(manual,studioAudioBindings(plain)),manual)
})
