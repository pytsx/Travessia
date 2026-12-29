import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene,Group} from '@travessia/engine/three'
import {blank,makeWorld,simulate,validate} from '../studio/world.js'
import {studioPlayer} from '../studio/player.js'
import {editStudioOperations} from '../studio/operations-authoring.js'
import {saveRecipe,bindRecipe,compileLibrary} from '../studio/authoring/library.js'
import {playback} from '../studio/authoring/playback.js'

// CPU-only input adapter to exercise the actual studioPlayer listener and
// existing native fixed tick. This is not a trusted browser input claim;
// the original independent native editor/HTML cases remain required.
function eventInput(){
 const priorWindow=globalThis.window,priorDocument=globalThis.document
 const win=new EventTarget(),doc=new EventTarget(),canvas=new EventTarget();win.performance=globalThis.performance
 doc.activeElement=canvas;doc.pointerLockElement=null;doc.hidden=false;doc.hasFocus=()=>true
 canvas.focus=()=>{doc.activeElement=canvas}
 globalThis.window=win;globalThis.document=doc
 const send=(type,repeat=false)=>{const e=new Event(type,{cancelable:true});Object.defineProperties(e,{code:{value:'KeyE'},repeat:{value:repeat}});win.dispatchEvent(e)}
 return {canvas,keyDown:repeat=>send('keydown',repeat),keyUp:()=>send('keyup'),blur(){doc.activeElement=null;canvas.dispatchEvent(new Event('blur'))},
  focus:()=>canvas.focus(),dispose(){if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument}}
}
const dt=1/60,block=(id,x,z)=>({id,kind:'block',x,z,y:0,scale:1,yaw:0,solid:true})
function documentFor(kind){
 const doc={...blank(),entities:[block(1,0,5.4)]}
 if(kind==='wall')doc.entities.push(block(2,0,6.1))
 doc.operations=editStudioOperations(doc,{type:'add',step:{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Marco'}}).recipe
 saveRecipe(doc,'vfx','signal',{version:1,seed:10,components:[{type:'ring',duration:.2,size:.5}]})
 if(kind!=='no-binding')bindRecipe(doc,'signal','operation:target-1')
 doc.audio={version:1,cues:[{id:'signal',asset:'bell',category:'signal',priority:2,gain:.5,rate:1,reference:4,cutoff:4000,loop:false,anchor:'world',offset:0,duration:1}],emitters:[{id:'operation',cue:'signal',trigger:'operation',target:'target-1',position:{x:20,y:0,z:20}}]}
 validate(doc);return doc
}

test('actual extracted player visit forwards only eligible accepted operation cues, cancellation/held/reopen keep single native authority',()=>{
 const input=eventInput(),scene=new Scene(),cam=new Group(),root=new Group(),receipts=[]
 cam.position.set(0,1,7)
 let sim,field,shown,doc,time=0,priorBody
 const player=studioPlayer(input.canvas,{fire(){},leave(){},camera(){},operationPresentation:receipt=>{receipts.push(receipt);shown.operationCue(receipt)}})
 const tick=(count=1)=>{for(let i=0;i<count;i++){player.step(dt,sim,field);sim.step(dt);time+=dt;shown.draw(sim,time)}}
 const end=()=>{player.exit();shown?.dispose();sim?.dispose();shown=sim=undefined;assert.equal(scene.children.length,0)}
 const open=kind=>{
  if(sim)end()
  doc=documentFor(kind)
  const terrain=makeWorld(doc);field=terrain.field;sim=simulate(doc,terrain)
  shown=playback(compileLibrary(doc),{scene,cam,height:(x,z)=>field.height(x,z),visuals:new Map(),particles:128,player:{root}})
  player.enter(sim,field,doc.movementProfile,null,null,doc);player.setRunning(true);time=0
  const body=player.body;assert.notEqual(body,priorBody);priorBody=body;tick(3);assert.equal(body.grounded,true);assert.equal(shown.inspect().effects,0);return body
 }
 try{
  open('wall');assert.equal(player.interaction.target,undefined);input.keyDown();tick(12);input.keyUp();assert.deepEqual(receipts,[]);assert.deepEqual(sim.drainAudioFacts(),[]);assert.equal(player.interaction.committed,0);assert.equal(shown.inspect().effects,0)
  const body=open('accepted'),inventory=body.items,authored=structuredClone(doc)
  assert.equal(player.interaction.target,1)
  input.keyDown();tick();input.blur();input.keyUp();tick(12);assert.equal(player.interaction.cancelled,1);assert.deepEqual(receipts,[]);assert.deepEqual(sim.drainAudioFacts(),[])
  input.focus();tick(3);assert.equal(player.interaction.target,1);input.keyDown()
  tick(2);assert.equal(receipts.length,0);input.keyDown(true);tick(2);assert.equal(receipts.length,1)
  assert.equal(player.interaction.committed,1);assert.equal(shown.inspect().effects,1)
  const native=sim.drainAudioFacts();assert.equal(native.length,1);assert.deepEqual(native[0].position,receipts[0].position)
  const accepted=player.interaction.operations.accepted[0];assert.equal(accepted.token,receipts[0].token);assert.deepEqual(accepted.position,receipts[0].position)
  for(let i=0;i<180;i++){input.keyDown(true);tick()}
  input.keyUp();input.keyDown();tick(12);input.keyUp();assert.equal(receipts.length,1);assert.equal(player.interaction.committed,1);assert.equal(shown.inspect().effects,0);assert.deepEqual(sim.drainAudioFacts(),[])
  assert.equal(player.body,body);assert.equal(player.body.items,inventory);assert.deepEqual(doc,authored)
  open('no-binding');input.keyDown();tick(5);input.keyUp();assert.equal(player.interaction.committed,1);assert.equal(receipts.length,1,'audio-only target must not call VFX port');assert.equal(sim.drainAudioFacts().length,1);assert.equal(shown.inspect().effects,0)
  open('accepted');input.keyDown();tick(5);input.keyUp();assert.equal(player.interaction.committed,1);assert.equal(receipts.length,2,'new native binding has fresh presentation lease');assert.equal(sim.drainAudioFacts().length,1);assert.equal(shown.inspect().effects,1)
 }finally{if(sim)end();input.dispose()}
})

// Native physics/control negative control for audio-button focus changes: an
// E edge before a fresh interaction resolve must not act on a stale prompt.
test('focus reacquisition requires an actual fixed-tick target before a new interaction edge',()=>{
 const input=eventInput(),doc=documentFor('accepted'),terrain=makeWorld(doc),field=terrain.field,sim=simulate(doc,terrain)
 const player=studioPlayer(input.canvas,{fire(){},leave(){},camera(){},operationPresentation(){}})
 const tick=(count=1)=>{for(let i=0;i<count;i++){player.step(dt,sim,field);sim.step(dt)}}
 try{
  player.enter(sim,field,doc.movementProfile,null,null,doc);player.setRunning(true);tick(3)
  assert.equal(player.interaction.target,1)
  input.blur();assert.equal(player.interaction.target,undefined)
  input.focus();input.keyDown();input.keyUp();tick(12)
  assert.equal(player.interaction.committed,0,'early edge cannot use stale focus');assert.equal(player.interaction.target,1)
  input.blur();input.focus();tick(1);assert.equal(player.interaction.target,1)
  input.keyDown();input.keyUp();tick(12)
  assert.equal(player.interaction.committed,1,'fresh target and real action edge accept exactly once')
 }finally{player.exit();sim.dispose();input.dispose()}
})
